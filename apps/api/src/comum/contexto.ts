import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Quem esta pedindo, e sob qual requisicao.
 *
 * Fica em AsyncLocalStorage para que `appendAudit` e a RLS nunca dependam de alguem
 * lembrar de repassar o `requestId` por parametro ate o fundo da pilha. Esquecer de
 * repassar seria um evento de auditoria sem rastro — exatamente o que nao pode existir.
 */
export interface Ator {
  kind: 'customer' | 'staff' | 'partner' | 'ai' | 'system';
  /** Id do proprio ator (cliente, atendente, usuario do parceiro). */
  id: string | null;
  /** De quem sao os dados. Para o cliente e o proprio id; para o atendente, nulo. */
  customerId: string | null;
  /**
   * Parceiro do clube de cupons (§10). Existe so para o ator 'partner'.
   *
   * Ele NAO entra em app_is_staff(): o parceiro enxerga os cupons das proprias
   * ofertas e nada mais. Tratar parceiro como staff seria dar a uma pizzaria a
   * mesma visao que o supervisor de atendimento tem.
   */
  partnerId?: string | null;
  /** Sessao que emitiu o token, quando houver. */
  sessaoId?: string | null;
  appInstallId?: string | null;
  ehEmpresa?: boolean;
  /** Papel e permissoes do atendente. Vazios para o assinante. */
  papel?: string;
  permissoes?: string[];
  /**
   * Departamentos que o atendente atende — os canais de `tickets.channel`.
   *
   * `['*']` atende a todos. Ausente ou vazio NAO e "todos": e "nenhum", e a fila
   * volta vazia. Um token emitido antes do departamento existir cai nesse caso de
   * proposito — e o unico jeito de a omissao errar para o lado seguro.
   */
  canais?: string[];
}

export interface ContextoRequisicao {
  requestId: string;
  ator: Ator;
  ip: string | null;
  userAgent: string | null;
}

const armazem = new AsyncLocalStorage<ContextoRequisicao>();

export const ATOR_SISTEMA: Ator = { kind: 'system', id: null, customerId: null };

export function comContexto<T>(contexto: ContextoRequisicao, fn: () => T): T {
  return armazem.run(contexto, fn);
}

export function contextoAtual(): ContextoRequisicao | undefined {
  return armazem.getStore();
}

/**
 * Usa o contexto ou explode. Chamado de dentro da auditoria: preferimos falhar a
 * gravar um evento sem `request_id`, que e a chave que liga o log ao chamado do cliente.
 */
export function exigirContexto(): ContextoRequisicao {
  const c = armazem.getStore();
  if (!c) {
    throw new Error(
      'Sem contexto de requisicao. Toda escrita auditavel precisa rodar dentro de comContexto().',
    );
  }
  return c;
}
