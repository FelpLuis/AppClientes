import type { Tx } from '../comum/unidade-de-trabalho';
import { config } from '../config/config';
import type { MensagemFcm } from './fcm';

export const TOPICO_PUSH_MENSAGEM = 'push.mensagem';
export const TOPICO_PUSH_CAMPANHA = 'push.campanha';

/** Tópico do FCM que todo app assina ao entrar. Uma chamada chega a todos os celulares. */
export const TOPICO_FCM_CAMPANHAS = 'campanhas';

/**
 * Canais de notificação do Android. Os ids precisam ser os mesmos que o app cria em
 * `lib/dados/notificacoes.dart`: aviso para canal que não existe cai no canal genérico,
 * e o cliente perde a opção de silenciar só as campanhas.
 */
export const CANAL_ATENDIMENTO = 'atendimento';
export const CANAL_CAMPANHAS = 'campanhas';

const ICONE = 'ic_notificacao';
const COR = '#1463F3';
const LIMITE_DO_TEXTO = 180;

export interface TarefaDeAvisoDeMensagem {
  ticketId: string;
  mensagemId: string;
}

export interface TarefaDeAvisoDeCampanha {
  campanhaId: string;
}

export function pushLigado(): boolean {
  return Boolean(config().FCM_CREDENCIAL);
}

/**
 * Enfileira o aviso de mensagem do atendimento, NA MESMA transação que grava a
 * mensagem (invariante 4): se a transação desfizer, o celular não toca por uma
 * mensagem que não existe.
 *
 * Só para o que vem do lado da empresa — atendente do console, do chat do NOC, o
 * encerramento. O que o próprio cliente escreveu não avisa ninguém no celular dele.
 */
export async function avisarNoCelular(tx: Tx, tarefa: TarefaDeAvisoDeMensagem): Promise<void> {
  if (!pushLigado()) return;
  await tx.outbox.create({
    data: {
      topic: TOPICO_PUSH_MENSAGEM,
      payload: { ticketId: tarefa.ticketId, mensagemId: tarefa.mensagemId },
      idempotencyKey: `${TOPICO_PUSH_MENSAGEM}:${tarefa.mensagemId}`,
    },
  });
}

interface CampanhaParaAviso {
  id: string;
  publishedAt: Date | null;
  startsAt: Date;
  endsAt: Date | null;
  notifiedAt: Date | null;
  deletedAt: Date | null;
}

/**
 * Quando o aviso da campanha deve sair: agora, no começo agendado, ou nunca.
 *
 * Nunca: rascunho, excluída, já encerrada ou já avisada. O aviso é de "entrou no
 * ar" — editar o texto de uma campanha que já avisou não toca 8 mil celulares de novo.
 */
export function momentoDoAviso(c: CampanhaParaAviso, agora = new Date()): Date | null {
  if (!c.publishedAt || c.deletedAt || c.notifiedAt) return null;
  if (c.endsAt && c.endsAt <= agora) return null;
  return c.startsAt > agora ? c.startsAt : agora;
}

/**
 * Agenda o aviso pelo próprio outbox: `available_at` no começo da campanha, e o relay
 * só pega a linha quando a hora chega. Sem cron, e sobrevive a reinício da API.
 *
 * A chave leva publicação e começo: mudar o horário agenda um aviso novo (o antigo,
 * ao rodar, vê que ainda não começou e desiste), e tirar do ar e publicar de novo
 * antes do começo também. O `notified_at` impede que dois deles saiam.
 */
export async function agendarAvisoDeCampanha(tx: Tx, c: CampanhaParaAviso): Promise<void> {
  if (!pushLigado()) return;
  const quando = momentoDoAviso(c);
  if (!quando || !c.publishedAt) return;
  await tx.outbox.createMany({
    data: [
      {
        topic: TOPICO_PUSH_CAMPANHA,
        payload: { campanhaId: c.id },
        idempotencyKey: `${TOPICO_PUSH_CAMPANHA}:${c.id}:${c.publishedAt.getTime()}:${c.startsAt.getTime()}`,
        availableAt: quando,
      },
    ],
    skipDuplicates: true,
  });
}

function encurtar(texto: string): string {
  const limpo = texto.replace(/\s+/g, ' ').trim();
  return limpo.length > LIMITE_DO_TEXTO ? `${limpo.slice(0, LIMITE_DO_TEXTO - 1)}…` : limpo;
}

export function avisoDeMensagem(dados: {
  token: string;
  chamadoId: string;
  protocolo: string;
  remetenteNome: string | null;
  texto: string | null;
  anexos: number;
}): MensagemFcm {
  const titulo = dados.remetenteNome ? `${dados.remetenteNome} · Atendimento UpDown` : 'Atendimento UpDown';
  const corpo = dados.texto?.trim()
    ? encurtar(dados.texto)
    : dados.anexos > 0
      ? 'Enviou um anexo. Toque para ver.'
      : 'Você tem uma nova mensagem.';
  return {
    token: dados.token,
    notification: { title: titulo, body: corpo },
    data: { tipo: 'mensagem', chamadoId: dados.chamadoId, protocolo: dados.protocolo },
    android: {
      priority: 'HIGH',
      notification: {
        channel_id: CANAL_ATENDIMENTO,
        // Uma notificação por conversa: a segunda mensagem substitui a primeira na
        // aba em vez de empilhar cinco avisos da mesma conversa.
        tag: `chamado-${dados.chamadoId}`,
        icon: ICONE,
        color: COR,
      },
    },
  };
}

const TEXTO_PADRAO_DA_CAMPANHA: Record<string, string> = {
  sorteio: 'Tem sorteio novo no app. Toque para ver como participar.',
  marketing: 'Tem novidade para você no app da UpDown.',
  manutencao: 'Aviso de manutenção na rede. Toque para ver os detalhes.',
};

export function avisoDeCampanha(
  dados: {
    id: string;
    tipo: string;
    titulo: string;
    subtitulo: string | null;
    imagemUrl: string | null;
    endsAt: Date | null;
  },
  agora = new Date(),
): MensagemFcm {
  // Celular desligado recebe o aviso quando volta — mas não depois de a campanha acabar.
  const ttlSegundos = dados.endsAt
    ? Math.max(60, Math.min(3 * 86400, Math.floor((dados.endsAt.getTime() - agora.getTime()) / 1000)))
    : 3 * 86400;
  return {
    topic: TOPICO_FCM_CAMPANHAS,
    notification: {
      title: encurtar(dados.titulo),
      body: encurtar(dados.subtitulo?.trim() || TEXTO_PADRAO_DA_CAMPANHA[dados.tipo] || 'Novidade no app da UpDown.'),
      ...(dados.imagemUrl ? { image: dados.imagemUrl } : {}),
    },
    data: { tipo: 'campanha', campanhaId: dados.id },
    android: {
      // Campanha não acorda o celular fora de hora; mensagem do atendente, sim.
      priority: dados.tipo === 'manutencao' ? 'HIGH' : 'NORMAL',
      ttl: `${ttlSegundos}s`,
      notification: { channel_id: CANAL_CAMPANHAS, tag: `campanha-${dados.id}`, icon: ICONE, color: COR },
    },
  };
}
