import { ForbiddenException } from '@nestjs/common';
import { canalAtendimento, escopoDeCanais, ROTULO_CANAL } from '@updown/contracts';
import type { CanalAtendimento } from '@updown/contracts';
import type { Ator } from './contexto';
import type { Tx } from './unidade-de-trabalho';

/**
 * Departamento do atendente, do lado da aplicacao (§6.2).
 *
 * A barreira de verdade e a RLS da migration 016: mesmo que todo `WHERE` daqui
 * suma, o Postgres nao devolve chamado de departamento alheio. Este arquivo existe
 * pelos outros dois motivos de sempre:
 *
 * 1. **Erro que explica.** Sem ele, o atendente de suporte que filtrasse a fila por
 *    "Financeiro" veria uma lista vazia e abriria chamado interno perguntando por que
 *    a fila sumiu. Com ele, a resposta diz o nome do departamento e que ele nao e dele.
 * 2. **Consulta que usa indice.** `tickets_fila_por_canal` so entra em jogo se o
 *    `WHERE channel IN (...)` estiver na consulta; a politica de RLS filtra depois.
 */

const TODOS = canalAtendimento.options;

/**
 * Os departamentos do ator, ou `null` quando nao ha o que restringir.
 *
 * `null` para quem nao e atendente de proposito: o assinante ja e limitado por
 * `customer_id` e o parceiro nem chega nestas rotas. Misturar as duas restricoes
 * aqui faria o cliente sumir da propria lista de chamados.
 */
export function canaisDoAtor(ator: Ator): CanalAtendimento[] | null {
  if (ator.kind !== 'staff') return null;
  return escopoDeCanais(ator.canais ?? [], TODOS);
}

/** Pedaco de `where` para o Prisma. Objeto vazio quando o ator ve todos. */
export function filtroDeCanal(ator: Ator): { channel?: { in: CanalAtendimento[] } } {
  const canais = canaisDoAtor(ator);
  return canais === null ? {} : { channel: { in: canais } };
}

/**
 * Recusa o canal que o atendente pediu e nao atende.
 *
 * Recusar, e nao devolver lista vazia: "nao tem nada" e "nao e com voce" sao
 * respostas diferentes, e so a segunda faz a pessoa procurar quem atende.
 */
export function exigirCanalPermitido(ator: Ator, canal: CanalAtendimento): void {
  const canais = canaisDoAtor(ator);
  if (canais === null || canais.includes(canal)) return;

  throw new ForbiddenException({
    mensagem:
      `Seu perfil não atende ${ROTULO_CANAL[canal] ?? canal}. ` +
      (canais.length > 0
        ? `Você atende: ${canais.map((c) => ROTULO_CANAL[c] ?? c).join(', ')}.`
        : 'Seu perfil ainda não tem departamento. Fale com quem administra o console.'),
  });
}

/**
 * O atendente pode abrir a ficha deste assinante?
 *
 * O vinculo e o atendimento: assinante que tem chamado num departamento do atendente
 * e assinante dele. Nao existe "cliente do vendedor" no esquema, e inventar uma
 * carteira agora seria decidir no codigo uma regra que e da Operacao.
 *
 * A recusa e a MESMA para cliente inexistente e para cliente de outro departamento.
 * Duas respostas diferentes transformariam esta rota em consulta de "este CPF e
 * cliente daqui?" para quem nao deveria poder perguntar.
 */
export async function exigirClienteNoEscopo(
  tx: Tx,
  ator: Ator,
  clienteId: string,
): Promise<void> {
  const canais = canaisDoAtor(ator);
  if (canais === null) return;

  const atendimento = await tx.ticket.findFirst({
    where: { customerId: clienteId, channel: { in: canais } },
    select: { id: true },
  });
  if (atendimento) return;

  throw new ForbiddenException({
    mensagem:
      'Este assinante não tem atendimento no seu departamento. ' +
      'Quem atende o departamento dele consegue abrir a ficha.',
  });
}
