import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  AbrirChamado,
  Chamado,
  ConexaoAtualDoAparelho,
  ConexaoDoAparelho,
  ConsultaChamados,
  ConsultaFila,
  DiagnosticoDoAparelho,
  ItemDaFila,
} from '@updown/contracts';
import { decryptOptional, mascararDoc } from '@updown/db';
import type { Ator } from '../comum/contexto';
import { exigirCanalPermitido, filtroDeCanal } from '../comum/escopo-de-canal';
import { UnidadeDeTrabalho, type Tx } from '../comum/unidade-de-trabalho';
import { config } from '../config/config';
import { EventosService } from '../eventos/eventos.service';
import { espelharNoNoc } from '../noc/espelho';
import { enviarAoOpa } from '../opa/espelho';
import { avisarNoCelular } from '../notificacoes/avisos';
import { deveEncaminharConexao } from './conexao-do-aparelho';
import { calcularPrioridade, calcularSla } from './politica-prioridade';

@Injectable()
export class TicketsService {
  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly eventos: EventosService,
  ) {}

  async abrir(ator: Ator, dados: AbrirChamado): Promise<Chamado> {
    const customerId = ator.customerId;
    if (!customerId) throw new ForbiddenException({ mensagem: 'Entre na sua conta para continuar.' });

    const aberto = await this.uow.executar(ator, async (tx, auditar) => {
      const contrato = await tx.contract.findFirst({
        where: {
          customerId,
          deletedAt: null,
          ...(dados.contratoId ? { id: dados.contratoId } : {}),
        },
        select: { id: true, isDelinquent: true },
        orderBy: { createdAt: 'asc' },
      });

      const ehEmpresa = ator.ehEmpresa ?? false;
      const entrada = {
        canal: dados.canal,
        ehEmpresa,
        inadimplente: contrato?.isDelinquent ?? false,
      };
      const prioridade = calcularPrioridade(entrada);
      const slaMinutos = calcularSla(entrada, {
        cnpj: config().SLA_CNPJ_MINUTOS,
        padrao: config().SLA_PADRAO_MINUTOS,
      });

      // Protocolo por funcao do banco: o UPSERT com RETURNING e atomico, entao dois
      // clientes abrindo chamado no mesmo milissegundo recebem numeros diferentes.
      const [linha] = await tx.$queryRawUnsafe<{ protocolo: string }[]>(
        'SELECT proximo_protocolo() AS protocolo',
      );
      if (!linha) throw new Error('proximo_protocolo() nao devolveu numero.');
      const protocolo = linha.protocolo;

      const chamado = await tx.ticket.create({
        data: {
          protocol: protocolo,
          customerId,
          contractId: contrato?.id ?? null,
          channel: dados.canal,
          subtype: dados.subtipo ?? null,
          subject: dados.assunto ?? null,
          priority: prioridade,
          slaDueAt: new Date(Date.now() + slaMinutos * 60_000),
        },
      });

      const mensagensDoNoc: string[] = [];
      const mensagensDoOpa: string[] = [];

      // Fluxo de retencao: o motivo do cancelamento e registrado ANTES de o chamado
      // existir para o atendente. Quem for atender ja abre a conversa sabendo o porque —
      // perguntar de novo "por que quer cancelar?" e o que faz o cliente desistir de vez.
      if (dados.canal === 'cancelamento' && dados.motivoCancelamento) {
        const motivo = await tx.message.create({
          data: {
            ticketId: chamado.id,
            senderKind: 'system',
            kind: 'sistema',
            body: `Motivo informado pelo cliente: ${dados.motivoCancelamento}`,
            metadata: { motivo_cancelamento: dados.motivoCancelamento },
          },
        });
        mensagensDoNoc.push(motivo.id);
      }

      if (dados.primeiraMensagem) {
        const primeira = await tx.message.create({
          data: {
            ticketId: chamado.id,
            senderKind: 'customer',
            senderId: customerId,
            kind: 'texto',
            body: dados.primeiraMensagem,
          },
        });
        mensagensDoNoc.push(primeira.id);
        mensagensDoOpa.push(primeira.id);
      }

      // O chamado entra na fila do setor no chat do NOC. Pelo outbox, nunca aqui dentro.
      await espelharNoNoc(tx, { ticketId: chamado.id, mensagemIds: mensagensDoNoc });
      // No Opa, o atendimento só nasce com a primeira mensagem do cliente.
      await enviarAoOpa(tx, { ticketId: chamado.id, mensagemIds: mensagensDoOpa });

      await auditar({
        action: 'ticket.open',
        entity: 'ticket',
        entityId: chamado.id,
        after: {
          protocolo,
          canal: dados.canal,
          prioridade,
          eh_empresa: ehEmpresa,
          sla_minutos: slaMinutos,
        },
      });

      return this.paraChamado(chamado, 0, dados.primeiraMensagem ?? null);
    });

    // Depois do commit: é este evento que põe o chamado na fila do console na hora.
    // Publicado dentro da transação, o console recarregaria a fila antes de o chamado
    // existir para a leitura dele — e o cliente ficaria esperando até a próxima volta.
    await this.eventos.chamadoAtualizado(customerId, aberto.id, 'aberto', dados.canal);
    return aberto;
  }

  /** Chamados do cliente, limitados a janela que o app mostra (§13.4: 90 dias). */
  async listarDoCliente(ator: Ator, consulta: ConsultaChamados): Promise<Chamado[]> {
    const desde = new Date(Date.now() - config().CUSTOMER_HISTORY_DAYS * 86400000);

    return this.uow.executar(ator, async (tx) => {
      const chamados = await tx.ticket.findMany({
        where: {
          customerId: ator.customerId ?? undefined,
          openedAt: { gte: desde },
          ...(consulta.status ? { status: consulta.status } : {}),
          ...(consulta.canal ? { channel: consulta.canal } : {}),
        },
        orderBy: { openedAt: 'desc' },
        take: consulta.limite,
        ...(consulta.cursor ? { cursor: { id: consulta.cursor }, skip: 1 } : {}),
      });

      return Promise.all(chamados.map((c) => this.enriquecer(tx, c)));
    });
  }

  /**
   * Fila do atendente. A ordenacao (status, prioridade, abertura) e exatamente a do
   * indice parcial `tickets_fila` criado na sessao 1 — mudar uma sem a outra faz o
   * PostgreSQL varrer a tabela inteira.
   */
  async fila(ator: Ator, consulta: ConsultaFila): Promise<ItemDaFila[]> {
    // Departamento (§6.2): o filtro que o atendente escolheu tem que caber no que o
    // papel dele atende. Pedir um canal de fora e recusa com nome, nao lista vazia —
    // sem canal escolhido, a fila ja nasce restrita ao departamento.
    if (consulta.canal) exigirCanalPermitido(ator, consulta.canal);
    const escopo = consulta.canal ? { channel: consulta.canal } : filtroDeCanal(ator);

    return this.uow.executar(ator, async (tx) => {
      const chamados = await tx.ticket.findMany({
        where: {
          status: { not: 'fechado' },
          ...escopo,
          ...(consulta.apenasMeus && ator.id ? { assignedTo: ator.id } : {}),
        },
        orderBy: [{ priority: 'asc' }, { openedAt: 'asc' }],
        take: consulta.limite,
        include: {
          customer: { select: { id: true, name: true, docType: true, docEnc: true } },
          contract: { select: { isDelinquent: true } },
        },
      });

      const agora = Date.now();
      return Promise.all(
        chamados.map(async (c) => {
          const base = await this.enriquecer(tx, c);
          const documento = decryptOptional(c.customer.docEnc as Buffer) ?? '';
          return {
            ...base,
            cliente: {
              id: c.customer.id,
              nome: c.customer.name,
              // Mascarado SEMPRE na listagem (§6.3, minimizacao). Ver o documento
              // inteiro exige clique, justificativa e registro em audit_log.
              documentoMascarado: mascararDoc(documento),
              ehEmpresa: c.customer.docType === 'CNPJ',
              inadimplente: c.contract?.isDelinquent ?? false,
            },
            esperandoHaSegundos: Math.floor((agora - c.openedAt.getTime()) / 1000),
            slaEstourado: Boolean(c.slaDueAt && c.slaDueAt.getTime() < agora && !c.firstResponseAt),
          } satisfies ItemDaFila;
        }),
      );
    });
  }

  /**
   * Busca um chamado do ator. Quem nao e dono recebe 404, NAO 403: um 403 confirmaria
   * que o chamado existe, e "existe mas nao e seu" ja e informacao de outro cliente.
   */
  async buscar(ator: Ator, id: string): Promise<Chamado> {
    return this.uow.executar(ator, async (tx) => {
      // A RLS ja filtra por app.customer_id; o findFirst so devolve o que a politica
      // deixou passar. Sao duas barreiras para o mesmo erro, de propósito.
      const chamado = await tx.ticket.findFirst({ where: { id, ...filtroDeCanal(ator) } });
      if (!chamado) throw new NotFoundException({ mensagem: 'Chamado nao encontrado.' });
      return this.enriquecer(tx, chamado);
    });
  }

  async fechar(
    ator: Ator,
    id: string,
    dados: { enviarConversaPorEmail: boolean; notaDeEncerramento?: string },
  ): Promise<Chamado> {
    let aviso: { customerId: string; canal: string } | null = null;

    const resultado = await this.uow.executar(ator, async (tx, auditar) => {
      const antes = await tx.ticket.findFirst({ where: { id, ...filtroDeCanal(ator) } });
      if (!antes) throw new NotFoundException({ mensagem: 'Chamado nao encontrado.' });
      if (antes.status === 'fechado') {
        // Fechar duas vezes nao e erro do cliente: ele tocou no botao duas vezes.
        return this.enriquecer(tx, antes);
      }
      aviso = { customerId: antes.customerId, canal: antes.channel };

      const nota = dados.notaDeEncerramento
        ? await tx.message.create({
            data: {
              ticketId: id,
              senderKind: ator.kind === 'staff' ? 'staff' : 'customer',
              senderId: ator.id,
              kind: 'sistema',
              body: dados.notaDeEncerramento,
            },
          })
        : null;

      const fechado = await tx.ticket.update({
        where: { id },
        data: { status: 'fechado', closedAt: new Date() },
      });

      // Encerra também a conversa no chat do NOC, para ela sair da fila de lá.
      await espelharNoNoc(tx, { ticketId: id, mensagemIds: nota ? [nota.id] : [] });
      // E o atendimento no Opa, se o chamado chegou a ir para lá.
      await enviarAoOpa(tx, { ticketId: id, mensagemIds: [], encerrar: true });
      // A nota do atendente ao encerrar é a última mensagem da conversa: avisa como as outras.
      if (nota && ator.kind === 'staff') {
        await avisarNoCelular(tx, { ticketId: id, mensagemId: nota.id });
      }

      // A geracao do PDF vai para o outbox, nao para dentro do request (invariante 4):
      // montar PDF e falar com SMTP sao chamadas externas e lentas.
      if (dados.enviarConversaPorEmail) {
        await tx.outbox.create({
          data: {
            topic: 'conversa.enviar_por_email',
            payload: { ticketId: id, customerId: antes.customerId, protocolo: antes.protocol },
          },
        });
      }

      await auditar({
        action: 'ticket.close',
        entity: 'ticket',
        entityId: id,
        before: { status: antes.status },
        after: {
          status: 'fechado',
          protocolo: antes.protocol,
          conversa_por_email: dados.enviarConversaPorEmail,
        },
      });

      return this.enriquecer(tx, fechado);
    });

    // Fora da transação, pelo mesmo motivo do `abrir`. Some da fila do console e o app
    // do cliente troca o compositor pelo aviso de conversa encerrada.
    const fechou = aviso as { customerId: string; canal: string } | null;
    if (fechou) await this.eventos.chamadoAtualizado(fechou.customerId, id, 'fechado', fechou.canal);
    return resultado;
  }

  /**
   * Guarda o que o app mediu do celular e leva ao chat do NOC. Só o dono do chamado
   * manda (a RLS e o `customerId` abaixo), e só com o chamado aberto: diagnóstico de
   * conversa encerrada não ajuda ninguém e seria coleta à toa.
   *
   * A auditoria registra que chegou e o que veio, sem as coordenadas: o log é para
   * conferir a ação, não para virar um segundo lugar onde a casa do cliente fica.
   */
  async registrarDiagnostico(ator: Ator, id: string, dados: DiagnosticoDoAparelho): Promise<void> {
    const customerId = ator.customerId;
    if (!customerId) throw new ForbiddenException({ mensagem: 'Entre na sua conta para continuar.' });

    await this.uow.executar(ator, async (tx, auditar) => {
      const chamado = await tx.ticket.findFirst({
        where: { id, customerId },
        select: { id: true, status: true },
      });
      if (!chamado) throw new NotFoundException({ mensagem: 'Chamado nao encontrado.' });
      if (chamado.status === 'fechado') return;

      await tx.ticket.update({ where: { id }, data: { deviceDiagnostic: dados } });
      await espelharNoNoc(tx, { ticketId: id, mensagemIds: [] });
      await auditar({
        action: 'ticket.diagnostic',
        entity: 'ticket',
        entityId: id,
        after: {
          conexao: dados.conexao,
          tem_velocidade: dados.velocidade !== null,
          tem_localizacao: dados.localizacao !== null,
          avisos: dados.avisos,
        },
      });
    });
  }

  /**
   * Leitura que o app repete a cada 20 s com a conversa aberta (conexão, local e,
   * no Wi-Fi, velocidade). Guarda sempre e manda ao NOC a cada leitura, com um piso
   * de 15 s contra reenvio em rajada (`deveEncaminharConexao`).
   *
   * Sem auditoria: não é ação do cliente, é telemetria da conversa aberta.
   */
  async registrarConexao(
    ator: Ator,
    id: string,
    dados: ConexaoDoAparelho,
    naRedeDaUpdown: boolean | null,
  ): Promise<void> {
    const customerId = ator.customerId;
    if (!customerId) throw new ForbiddenException({ mensagem: 'Entre na sua conta para continuar.' });

    await this.uow.executar(ator, async (tx) => {
      const chamado = await tx.ticket.findFirst({
        where: { id, customerId },
        select: { id: true, status: true, deviceConnection: true },
      });
      if (!chamado) throw new NotFoundException({ mensagem: 'Chamado nao encontrado.' });
      if (chamado.status === 'fechado') return;

      const atual: ConexaoAtualDoAparelho = { ...dados, naRedeDaUpdown };
      const anterior = (chamado.deviceConnection ?? null) as
        | (ConexaoAtualDoAparelho & { encaminhadaEm?: string })
        | null;
      const encaminhar = deveEncaminharConexao(anterior, atual, Date.now());
      await tx.ticket.update({
        where: { id },
        data: {
          deviceConnection: {
            ...atual,
            encaminhadaEm: encaminhar ? new Date().toISOString() : (anterior?.encaminhadaEm ?? null),
          },
        },
      });
      if (encaminhar) await espelharNoNoc(tx, { ticketId: id, mensagemIds: [] });
    });
  }

  /** Conta nao lidas e pega a ultima mensagem. Uma consulta por chamado da lista. */
  private async enriquecer(
    tx: Tx,
    c: {
      id: string;
      protocol: string;
      channel: string;
      subtype: string | null;
      subject: string | null;
      status: string;
      priority: number;
      openedAt: Date;
      closedAt: Date | null;
      slaDueAt: Date | null;
    },
  ): Promise<Chamado> {
    const [naoLidas, ultima] = await Promise.all([
      tx.message.count({ where: { ticketId: c.id, readAt: null, senderKind: { not: 'customer' } } }),
      tx.message.findFirst({
        where: { ticketId: c.id },
        orderBy: { createdAt: 'desc' },
        select: { body: true },
      }),
    ]);
    return this.paraChamado(c, naoLidas, ultima?.body ?? null);
  }

  private paraChamado(
    c: {
      id: string;
      protocol: string;
      channel: string;
      subtype: string | null;
      subject: string | null;
      status: string;
      priority: number;
      openedAt: Date;
      closedAt: Date | null;
      slaDueAt: Date | null;
    },
    naoLidas: number,
    ultimaMensagem: string | null,
  ): Chamado {
    return {
      id: c.id,
      protocolo: c.protocol,
      canal: c.channel as Chamado['canal'],
      subtipo: c.subtype,
      assunto: c.subject,
      status: c.status as Chamado['status'],
      prioridade: c.priority,
      abertoEm: c.openedAt.toISOString(),
      fechadoEm: c.closedAt?.toISOString() ?? null,
      slaVenceEm: c.slaDueAt?.toISOString() ?? null,
      naoLidas,
      ultimaMensagem,
    };
  }
}
