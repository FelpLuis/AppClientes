import { io, type Socket } from 'socket.io-client';

/**
 * Cliente do Webchat do Opa!Suite, falando o mesmo protocolo do widget do site
 * (`{OPA_URL}/js/opa.js`, socket.io 4). O Opa não documenta este protocolo; o que está
 * aqui foi conferido contra o servidor em 07/12/2026 (atendimento UPD2026434383).
 * Até outubro era na raiz com `opa_user`; o Opa trocou e a raiz passou a desconectar.
 *
 *   conecta em   {OPA_URL}/webchat  query opa_tipo=page&opa_token=<canal>[&opa_session=<s>]
 *   <- opa_session(s)                  identidade do visitante; reconectar com ela
 *                                      volta à mesma conversa
 *   -> mensagem('', '', {tipo:'texto', conteudo, dadosLogin})
 *   -> mensagem('', '', {tipo:'midia', conteudo:{nomeArquivo, data:<data URL>}, dadosLogin})
 *                                      (o widget limita a 10 MB)
 *   <- customer-service-status({customerServiceId, status:'in-chat'|'finished'})
 *   <- Message(atendimentoId, 'enviada'|'recebida', mensagem)
 *                                      'recebida' é o atendente ou o robô; a "API de
 *                                      envio de mensagens" deixou de ser chamada em dez/2026
 *   -> get_mensagens_atendimento_web_chat()   <- Messages([...]) histórico do atendimento
 *   -> encerrarAtendimento()
 *
 * Se o Opa mudar o widget, é aqui que quebra — e quebra lançando, para a fila tentar
 * de novo e o log dizer o quê.
 */

export interface DadosLogin {
  idWebPage: string;
  nomeUsuario: string;
}

export interface Confirmacao {
  atendimentoId: string;
  contatoId: string | null;
}

interface MensagemDoSocket {
  id_user?: { _id?: string } | null;
  id_rota?: unknown;
}

/** O que chega do Opa sem ser pedido: é por aqui que a resposta do atendente vem. */
export interface Ouvintes {
  sessao(opaSession: string): void;
  recebida(atendimentoId: string, mensagem: Record<string, unknown>): void;
  encerrado(atendimentoId: string): void;
  caiu(): void;
}

export class SessaoDoWebchat {
  private readonly socket: Socket;

  private constructor(socket: Socket) {
    this.socket = socket;
  }

  static async abrir(
    url: string,
    canal: string,
    opaUser: string | null,
    timeoutMs: number,
    ouvintes?: Ouvintes,
  ): Promise<SessaoDoWebchat> {
    const query = new URLSearchParams({ opa_tipo: 'page', opa_token: canal });
    if (opaUser) query.set('opa_session', opaUser);
    const socket = io(`${url}/webchat`, {
      query: Object.fromEntries(query),
      transports: ['websocket'],
      reconnection: false,
      timeout: timeoutMs,
    });
    const sessao = new SessaoDoWebchat(socket);
    socket.on('opa_session', (id: unknown) => {
      if (typeof id === 'string' && id) ouvintes?.sessao(id);
    });
    if (ouvintes) {
      socket.on('Message', (atendimentoId: unknown, modo: unknown, dados: unknown) => {
        if (
          modo === 'recebida' &&
          typeof atendimentoId === 'string' &&
          dados &&
          typeof dados === 'object'
        ) {
          ouvintes.recebida(atendimentoId, dados as Record<string, unknown>);
        }
      });
      // Histórico: o widget separa o que é do visitante pelo `id_user`; o resto é recebido.
      socket.on('Messages', (lista: unknown) => {
        if (!Array.isArray(lista)) return;
        for (const m of lista as Array<MensagemDoSocket & Record<string, unknown>>) {
          if (m && !m.id_user && typeof m.id_rota === 'string') ouvintes.recebida(m.id_rota, m);
        }
      });
      socket.on(
        'customer-service-status',
        (estado: { status?: unknown; customerServiceId?: unknown } | null) => {
          if (estado?.status === 'finished' && typeof estado.customerServiceId === 'string') {
            ouvintes.encerrado(estado.customerServiceId);
          }
        },
      );
      socket.on('disconnect', () => ouvintes.caiu());
    }
    await new Promise<void>((resolve, reject) => {
      const desistir = setTimeout(
        () => reject(new Error('Webchat do Opa não conectou a tempo')),
        timeoutMs,
      );
      socket.once('connect', () => {
        clearTimeout(desistir);
        resolve();
      });
      socket.once('connect_error', (e: Error) => {
        clearTimeout(desistir);
        reject(new Error(`Webchat do Opa recusou a conexão: ${e.message}`));
      });
    }).catch((e: unknown) => {
      socket.close();
      throw e;
    });
    return sessao;
  }

  /** Pede o histórico do atendimento aberto: traz o que chegou enquanto estava sem socket. */
  pedirHistorico(): void {
    this.socket.emit('get_mensagens_atendimento_web_chat');
  }

  async enviarTexto(conteudo: string, login: DadosLogin, timeoutMs: number): Promise<Confirmacao> {
    return this.enviar({ tipo: 'texto', conteudo }, login, timeoutMs);
  }

  async enviarArquivo(
    nomeArquivo: string,
    mime: string,
    conteudo: Buffer,
    login: DadosLogin,
    timeoutMs: number,
  ): Promise<Confirmacao> {
    const data = `data:${mime};base64,${conteudo.toString('base64')}`;
    return this.enviar({ tipo: 'midia', conteudo: { nomeArquivo, data } }, login, timeoutMs);
  }

  /**
   * Manda como o visitante e espera o Opa devolver a própria mensagem ("enviada"),
   * que é a prova de que ela entrou num atendimento.
   */
  private async enviar(
    mensagem:
      | { tipo: 'texto'; conteudo: string }
      | { tipo: 'midia'; conteudo: { nomeArquivo: string; data: string } },
    login: DadosLogin,
    timeoutMs: number,
  ): Promise<Confirmacao> {
    const confirmada = new Promise<Confirmacao>((resolve, reject) => {
      const desistir = setTimeout(() => {
        this.socket.off('Message', aoReceber);
        reject(new Error('Opa não confirmou a mensagem a tempo'));
      }, timeoutMs);
      const aoReceber = (atendimentoId: unknown, modo: unknown, dados: MensagemDoSocket | null) => {
        if (modo !== 'enviada' || typeof atendimentoId !== 'string') return;
        clearTimeout(desistir);
        this.socket.off('Message', aoReceber);
        resolve({ atendimentoId, contatoId: dados?.id_user?._id ?? null });
      };
      this.socket.on('Message', aoReceber);
    });
    this.socket.emit('mensagem', '', '', {
      ...mensagem,
      dadosLogin: {
        idWebPage: login.idWebPage,
        nomeUsuario: login.nomeUsuario,
        email: '',
        imagemPerfil: '',
      },
    });
    return confirmada;
  }

  /** Encerra o atendimento aberto. Sem atendimento aberto, o Opa não responde: não é erro. */
  async encerrar(timeoutMs: number): Promise<boolean> {
    const encerrado = new Promise<boolean>((resolve) => {
      const desistir = setTimeout(() => {
        this.socket.off('customer-service-status', aoMudar);
        resolve(false);
      }, timeoutMs);
      const aoMudar = (estado: { status?: unknown } | null) => {
        if (estado?.status !== 'finished') return;
        clearTimeout(desistir);
        this.socket.off('customer-service-status', aoMudar);
        resolve(true);
      };
      this.socket.on('customer-service-status', aoMudar);
    });
    this.socket.emit('encerrarAtendimento');
    return encerrado;
  }

  fechar(): void {
    this.socket.close();
  }
}
