import { io, type Socket } from 'socket.io-client';

/**
 * Cliente do Webchat do Opa!Suite, falando o mesmo protocolo do widget do site
 * (`{OPA_URL}/js/opa.js`, socket.io 4). O Opa não documenta este protocolo; o que está
 * aqui foi conferido contra o servidor em 03/10/2026 (atendimento UPD2026367833):
 *
 *   conecta com  query opa_tipo=page&opa_token=<canal>[&opa_user=<visitante>]
 *   <- opa_user(id)                    identidade do visitante; reconectar com ela
 *                                      volta à mesma conversa
 *   -> set_id_opa_user(idWebPage)      o "login" do widget
 *   -> mensagem('', '', {tipo:'texto', conteudo, dadosLogin})
 *   -> mensagem('', '', {tipo:'midia', conteudo:{nomeArquivo, data:<data URL>}, dadosLogin})
 *                                      (o widget limita a 10 MB)
 *   <- customer-service-status({customerServiceId, status:'in-chat'|'finished'})
 *   <- Message(atendimentoId, 'enviada'|'recebida', mensagem)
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
}

export class SessaoDoWebchat {
  private opaUser: string | null;
  private readonly socket: Socket;

  private constructor(socket: Socket, opaUser: string | null) {
    this.socket = socket;
    this.opaUser = opaUser;
  }

  static async abrir(
    url: string,
    canal: string,
    opaUser: string | null,
    timeoutMs: number,
  ): Promise<SessaoDoWebchat> {
    const query = new URLSearchParams({ opa_tipo: 'page', opa_token: canal });
    if (opaUser) query.set('opa_user', opaUser);
    const socket = io(url, {
      query: Object.fromEntries(query),
      transports: ['websocket'],
      reconnection: false,
      timeout: timeoutMs,
    });
    const sessao = new SessaoDoWebchat(socket, opaUser);
    socket.on('opa_user', (id: unknown) => {
      if (typeof id === 'string' && id) sessao.opaUser = id;
    });
    await new Promise<void>((resolve, reject) => {
      const desistir = setTimeout(() => reject(new Error('Webchat do Opa não conectou a tempo')), timeoutMs);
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

  /** Identidade do visitante; o Opa manda logo depois de conectar. */
  async identidade(esperaMs = 3000): Promise<string | null> {
    const fim = Date.now() + esperaMs;
    while (!this.opaUser && Date.now() < fim) await new Promise((r) => setTimeout(r, 100));
    return this.opaUser;
  }

  entrar(login: DadosLogin): void {
    this.socket.emit('set_id_opa_user', login.idWebPage);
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
    mensagem: { tipo: 'texto'; conteudo: string } | { tipo: 'midia'; conteudo: { nomeArquivo: string; data: string } },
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
      dadosLogin: { idWebPage: login.idWebPage, nomeUsuario: login.nomeUsuario, email: '', imagemPerfil: '' },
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
