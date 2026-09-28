/**
 * Casamento de permissão do RBAC (§6.2).
 *
 * Mora aqui, e não dentro do guard, porque duas coisas diferentes precisam da MESMA
 * resposta: o guard, para deixar a requisição passar, e a administração de contas,
 * para saber se sobrou alguém capaz de administrar depois de suspender ou rebaixar
 * uma conta. Duas cópias dessa regra divergem no dia em que alguém mudar uma só.
 */

/** `*` é do administrador; `ticket.*` cobre `ticket.read`, `ticket.reply` e o que vier. */
export function permite(permissoes: readonly string[], exigida: string): boolean {
  return (
    permissoes.includes('*') ||
    permissoes.includes(exigida) ||
    permissoes.some((p) => p.endsWith('.*') && exigida.startsWith(p.slice(0, -1)))
  );
}

/** A permissão que dá poder sobre as contas do console. */
export const PERMISSAO_ADMINISTRAR_CONTAS = 'staff.write';

/**
 * Quem consegue criar, rebaixar e suspender conta de atendente.
 *
 * É a pergunta que impede o console de ficar sem dono: suspender a última conta que
 * responde `true` aqui não deixaria ninguém para desfazer o engano, e não existe
 * rota para consertar isso de fora.
 */
export function podeAdministrarContas(permissoes: readonly string[]): boolean {
  return permite(permissoes, PERMISSAO_ADMINISTRAR_CONTAS);
}

// ---------------------------------------------------------------- departamentos
//
// Permissao responde "pode responder chamado?". Departamento responde "chamado de
// QUEM?". Sao perguntas diferentes, e ate aqui so a primeira existia: o atendente de
// vendas com `ticket.reply` abria a fila e lia a conversa de cobranca de qualquer
// assinante. Quem atende vendas nao precisa do historico financeiro de ninguem, e
// minimizacao (§6.3) nao e sobre confiar menos na pessoa — e sobre nao oferecer o
// dado que o trabalho dela nao pede.
//
// O departamento e o CANAL do chamado (`tickets.channel`), o mesmo vocabulario que o
// app mostra ao assinante nos seis botoes da home. Nao inventamos uma tabela de
// departamento ao lado: dois nomes para a mesma coisa divergem no dia em que alguem
// criar o departamento "Cobranca" e o canal continuar `financeiro`.
//
// Mora no papel, e nao na conta, porque foi assim que o pedido chegou e porque e o
// papel que ja carrega o "o que pode". Mover uma pessoa de departamento e trocar o
// papel dela — operacao que ja corta sessao e ja deixa elo no `audit_log`.

/** No papel, vale por "todos os departamentos". Mesmo simbolo do coringa de permissao. */
export const TODOS_OS_CANAIS = '*';

/**
 * O papel atende esse departamento?
 *
 * Lista vazia responde `false` para tudo, de proposito: e a mesma regra do
 * `permite([], ...)` e da RLS — negar por omissao, nunca liberar por omissao. Um papel
 * sem departamento nenhum nao ve fila; a coluna nasce com `{*}` justamente para que
 * isso so aconteca quando alguem escolher.
 */
export function atendeCanal(canais: readonly string[], canal: string): boolean {
  return canais.includes(TODOS_OS_CANAIS) || canais.includes(canal);
}

/** `true` quando o papel atende a todos — supervisao, nao um departamento a mais. */
export function atendeTodosOsCanais(canais: readonly string[]): boolean {
  return canais.includes(TODOS_OS_CANAIS);
}

/**
 * Os departamentos do papel, expandidos no vocabulario real.
 *
 * `universo` vem de quem chama (`canalAtendimento.options`) para esta funcao nao
 * depender do enum e continuar testavel com uma lista de mentira.
 */
export function canaisDoPapel<T extends string>(
  canais: readonly string[],
  universo: readonly T[],
): T[] {
  return atendeTodosOsCanais(canais) ? [...universo] : universo.filter((c) => canais.includes(c));
}

/**
 * O filtro que a consulta precisa: `null` quando nao ha o que filtrar.
 *
 * Distinguir `null` (ve tudo) de `[]` (nao ve nada) e o ponto inteiro. Um `undefined`
 * no meio do caminho vira "sem WHERE", e "sem WHERE" num escopo vazio e a fila inteira
 * aberta para quem nao deveria ter nenhuma.
 */
export function escopoDeCanais<T extends string>(
  canais: readonly string[],
  universo: readonly T[],
): T[] | null {
  return atendeTodosOsCanais(canais) ? null : canaisDoPapel(canais, universo);
}

// ------------------------------------------------------------ catalogo do painel
//
// O administrador monta papel escolhendo daqui, nunca digitando. A lista e acoplada
// ao codigo (`@ExigePermissao('doc.reveal')`): uma string inventada criaria papel que
// nao autoriza nada — ou, com um `*` fora do lugar, que autoriza tudo.

export interface PermissaoDoCatalogo {
  chave: string;
  area: string;
  rotulo: string;
}

export const CATALOGO_DE_PERMISSOES: readonly PermissaoDoCatalogo[] = [
  { chave: 'ticket.read', area: 'Atendimento', rotulo: 'Ver a fila e as conversas do departamento' },
  { chave: 'ticket.reply', area: 'Atendimento', rotulo: 'Responder chamados' },
  { chave: 'doc.reveal', area: 'Atendimento', rotulo: 'Ver o CPF/CNPJ completo do cliente' },
  { chave: 'audit.read', area: 'Atendimento', rotulo: 'Ver a linha do tempo de auditoria do cliente' },
  { chave: 'device.reboot', area: 'Aparelho', rotulo: 'Reiniciar o aparelho do cliente' },
  { chave: 'device.wifi', area: 'Aparelho', rotulo: 'Mexer no Wi-Fi do cliente' },
  { chave: 'trust_release.grant', area: 'Financeiro', rotulo: 'Liberar sinal por confiança' },
  { chave: 'referral.read', area: 'Indicações', rotulo: 'Ver indicações' },
  { chave: 'referral.convert', area: 'Indicações', rotulo: 'Converter indicação em venda' },
  { chave: 'referral.write', area: 'Indicações', rotulo: 'Recusar, creditar e excluir indicações' },
  { chave: 'raffle.read', area: 'Sorteios', rotulo: 'Ver sorteios no console' },
  { chave: 'raffle.write', area: 'Sorteios', rotulo: 'Criar, editar e excluir sorteios' },
  { chave: 'raffle.operate', area: 'Sorteios', rotulo: 'Comprometer, fechar, apurar e revelar' },
  { chave: 'club.write', area: 'Clube', rotulo: 'Parceiros, ofertas e acessos do parceiro' },
  { chave: 'content.write', area: 'Conteúdo', rotulo: 'Vídeos do app' },
  { chave: 'plan.write', area: 'Conteúdo', rotulo: 'Planos e preços da vitrine do app' },
  { chave: 'campaign.write', area: 'Conteúdo', rotulo: 'Campanhas da home do app (sorteio, marketing e manutenção)' },
  { chave: 'staff.read', area: 'Contas', rotulo: 'Ver contas e papéis do console' },
  { chave: 'staff.write', area: 'Contas', rotulo: 'Criar, editar e excluir contas e papéis' },
];

/** `*` (tudo), uma chave do catálogo, ou `<prefixo>.*` de um prefixo que existe. */
export function permissaoConhecida(p: string): boolean {
  if (p === '*') return true;
  if (p.endsWith('.*')) {
    const prefixo = p.slice(0, -1);
    return CATALOGO_DE_PERMISSOES.some((c) => c.chave.startsWith(prefixo));
  }
  return CATALOGO_DE_PERMISSOES.some((c) => c.chave === p);
}
