import type { SituacaoDoServico } from '@updown/contracts';

/** Uma checagem feita pelo servidor da UpDown. */
export interface Checagem {
  ok: boolean;
  /** Tempo até a resposta; `null` quando não houve resposta. */
  ms: number | null;
  em: string;
}

export interface Avaliacao {
  situacao: SituacaoDoServico;
  detalhe: string | null;
  latenciaMs: number | null;
  verificadoEm: string | null;
}

/** Quantas checagens o histórico guarda (uma por minuto: os últimos 10 minutos). */
export const TAMANHO_DO_HISTORICO = 10;

/** Resultado mais velho que isto não diz nada sobre agora. */
const VALIDADE_MS = 10 * 60 * 1000;

/**
 * Situação de um serviço a partir das últimas checagens (a mais recente primeiro).
 *
 * - **Fora do ar**: as 3 últimas falharam. Uma falha só é soluço de rede, e três
 *   minutos seguidos sem resposta não são.
 * - **Instável**: falhou agora, ou 2+ vezes nos últimos 10 minutos, ou está
 *   respondendo muito mais devagar que o normal dele.
 * - **Sem dados**: nada verificado nos últimos 10 minutos. Melhor dizer "não sei"
 *   do que mostrar verde de ontem.
 */
export function avaliarChecagens(historico: readonly Checagem[], agora = new Date()): Avaliacao {
  const recentes = historico.filter((c) => agora.getTime() - Date.parse(c.em) <= VALIDADE_MS);
  const ultima = recentes[0];
  if (!ultima) {
    return { situacao: 'sem_dados', detalhe: 'Ainda não verificamos este serviço.', latenciaMs: null, verificadoEm: null };
  }

  const base = { latenciaMs: ultima.ms, verificadoEm: ultima.em };
  const falhas = recentes.filter((c) => !c.ok).length;

  if (recentes.length >= 3 && recentes.slice(0, 3).every((c) => !c.ok)) {
    return { ...base, situacao: 'fora', detalhe: 'Não respondeu nas últimas 3 verificações, feitas a cada minuto.' };
  }
  if (!ultima.ok) {
    return { ...base, situacao: 'instavel', detalhe: 'Não respondeu na última verificação.' };
  }
  if (falhas >= 2) {
    return {
      ...base,
      situacao: 'instavel',
      detalhe: `Falhou ${falhas} das últimas ${recentes.length} verificações.`,
    };
  }

  // "Devagar" é relativo ao próprio serviço: 400 ms é normal para um e péssimo para
  // outro. Mediana, e não média, para um pico antigo não esconder o de agora.
  const anteriores = recentes.slice(1).filter((c) => c.ok && c.ms !== null).map((c) => c.ms as number);
  if (ultima.ms !== null && anteriores.length >= 3) {
    const normal = mediana(anteriores);
    if (ultima.ms > Math.max(1500, normal * 4)) {
      return {
        ...base,
        situacao: 'instavel',
        detalhe: `Respondendo devagar: ${ultima.ms} ms, quando o normal é perto de ${Math.round(normal)} ms.`,
      };
    }
  }

  return {
    ...base,
    situacao: 'online',
    detalhe: ultima.ms === null ? 'Respondeu normalmente.' : `Respondeu em ${ultima.ms} ms ao servidor da UpDown.`,
  };
}

/** O `indicator` do Atlassian Statuspage, traduzido para a tela. */
export function avaliarStatusOficial(
  nome: string,
  indicador: string | null,
  em: string,
): Avaliacao {
  const base = { latenciaMs: null, verificadoEm: em };
  switch (indicador) {
    case 'none':
      return { ...base, situacao: 'online', detalhe: `A página oficial do ${nome} informa: tudo funcionando.` };
    case 'minor':
    case 'maintenance':
      return { ...base, situacao: 'instavel', detalhe: `A página oficial do ${nome} informa: problema parcial.` };
    case 'major':
    case 'critical':
      return { ...base, situacao: 'fora', detalhe: `A página oficial do ${nome} informa: falha grave.` };
    default:
      return {
        ...base,
        situacao: 'sem_dados',
        detalhe: `Não conseguimos ler a página oficial do ${nome} agora.`,
      };
  }
}

/**
 * Uma rodada em que quase tudo falhou ao mesmo tempo aponta para a nossa saída, não
 * para dez empresas caindo no mesmo minuto. Essa rodada não entra no histórico.
 */
export function rodadaSuspeita(resultados: readonly boolean[]): boolean {
  if (resultados.length < 3) return false;
  const falhas = resultados.filter((ok) => !ok).length;
  return falhas / resultados.length >= 0.7;
}

function mediana(valores: number[]): number {
  const ordenados = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(ordenados.length / 2);
  return ordenados.length % 2 ? ordenados[meio]! : (ordenados[meio - 1]! + ordenados[meio]!) / 2;
}
