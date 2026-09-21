import type {
  CupomNoParceiro,
  Indicacao,
  ItemDaFila,
  LinhaDoTempoDeAuditoria,
  Mensagem,
  PainelDoParceiro,
  SessaoDeAtendente,
  SessaoDeParceiro,
  SorteioNoConsole,
} from '@updown/contracts';

const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';
const CHAVE_DA_SESSAO = 'updown.console.sessao';
const CHAVE_DO_PARCEIRO = 'updown.parceiro.sessao';

export class ErroDaApi extends Error {
  constructor(
    readonly codigo: string,
    mensagem: string,
    readonly requestId?: string,
  ) {
    super(mensagem);
  }
}

export function sessaoGuardada(): SessaoDeAtendente | null {
  if (typeof window === 'undefined') return null;
  const bruto = window.sessionStorage.getItem(CHAVE_DA_SESSAO);
  if (!bruto) return null;
  try {
    return JSON.parse(bruto) as SessaoDeAtendente;
  } catch {
    return null;
  }
}

/**
 * `sessionStorage`, não `localStorage`: o console roda em máquina compartilhada de
 * operação. Fechar a aba encerra a sessão — quem sentar depois não herda o acesso.
 */
export function guardarSessao(s: SessaoDeAtendente): void {
  window.sessionStorage.setItem(CHAVE_DA_SESSAO, JSON.stringify(s));
}

export function esquecerSessao(): void {
  window.sessionStorage.removeItem(CHAVE_DA_SESSAO);
}

/**
 * Sessão do parceiro do clube.
 *
 * Chave separada da do atendente, e não um campo a mais no mesmo objeto: as duas
 * podem coexistir na mesma máquina (o operador testando o painel), e um logout de um
 * lado não pode derrubar o outro. Também em `sessionStorage`, pelo mesmo motivo.
 */
export function sessaoDoParceiro(): SessaoDeParceiro | null {
  if (typeof window === 'undefined') return null;
  const bruto = window.sessionStorage.getItem(CHAVE_DO_PARCEIRO);
  if (!bruto) return null;
  try {
    return JSON.parse(bruto) as SessaoDeParceiro;
  } catch {
    return null;
  }
}

export function guardarSessaoDoParceiro(s: SessaoDeParceiro): void {
  window.sessionStorage.setItem(CHAVE_DO_PARCEIRO, JSON.stringify(s));
}

export function esquecerSessaoDoParceiro(): void {
  window.sessionStorage.removeItem(CHAVE_DO_PARCEIRO);
}

async function chamar<T>(
  caminho: string,
  opcoes: RequestInit & { comoParceiro?: boolean } = {},
): Promise<T> {
  const { comoParceiro, ...resto } = opcoes;
  const token = comoParceiro ? sessaoDoParceiro()?.accessToken : sessaoGuardada()?.accessToken;
  const resposta = await fetch(`${BASE}${caminho}`, {
    ...resto,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...resto.headers,
    },
  });

  if (resposta.status === 401) {
    if (comoParceiro) {
      esquecerSessaoDoParceiro();
      if (typeof window !== 'undefined') window.location.href = '/parceiro/entrar';
    } else {
      esquecerSessao();
      if (typeof window !== 'undefined') window.location.href = '/entrar';
    }
    throw new ErroDaApi('nao_autenticado', 'Sua sessão expirou. Entre novamente.');
  }

  const corpo = resposta.status === 204 ? null : await resposta.json();
  if (!resposta.ok) {
    const e = corpo as { codigo?: string; mensagem?: string; requestId?: string };
    throw new ErroDaApi(
      e?.codigo ?? 'interno',
      e?.mensagem ?? 'Não deu certo. Tente de novo.',
      e?.requestId,
    );
  }
  return corpo as T;
}

export const api = {
  entrar: (email: string, senha: string, totp?: string) =>
    chamar<SessaoDeAtendente | { precisaDeTotp: true; segredoParaCadastro: string | null; urlParaQrCode: string | null }>(
      '/staff/login',
      { method: 'POST', body: JSON.stringify({ email, senha, ...(totp ? { totp } : {}) }) },
    ),

  fila: (canal?: string) =>
    chamar<ItemDaFila[]>(`/tickets/queue?limite=50${canal ? `&canal=${canal}` : ''}`),

  mensagens: (chamadoId: string) =>
    chamar<Mensagem[]>(`/tickets/${chamadoId}/messages?limite=100`),

  responder: (chamadoId: string, texto: string, idNoApp: string) =>
    chamar<Mensagem>(`/tickets/${chamadoId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ texto, midiaIds: [], idNoApp }),
    }),

  auditoria: (clienteId: string) =>
    chamar<LinhaDoTempoDeAuditoria>(`/staff/customers/${clienteId}/audit?limite=200`),

  revelarDocumento: (clienteId: string, justificativa: string) =>
    chamar<{ documento: string; reveladoEm: string }>(
      `/staff/customers/${clienteId}/reveal-document`,
      { method: 'POST', body: JSON.stringify({ justificativa }) },
    ),

  // ------------------------------------------------------------- sorteio (§9)
  sorteios: () => chamar<SorteioNoConsole[]>('/staff/raffles'),

  comprometerSorteio: (id: string) =>
    chamar<SorteioNoConsole>(`/staff/raffles/${id}/commit`, {
      method: 'POST',
      body: JSON.stringify({ confirmado: true }),
    }),

  fecharSorteio: (id: string) =>
    chamar<SorteioNoConsole>(`/staff/raffles/${id}/close`, { method: 'POST' }),

  apurarSorteio: (id: string, entropia: string) =>
    chamar<SorteioNoConsole>(`/staff/raffles/${id}/draw`, {
      method: 'POST',
      body: JSON.stringify({ entropia, confirmado: true }),
    }),

  revelarSorteio: (id: string) =>
    chamar<SorteioNoConsole>(`/staff/raffles/${id}/reveal`, { method: 'POST' }),

  // --------------------------------------------------------- indicação (§12)
  converterIndicacao: (documento: string, contratoId: string, primeiraFaturaPaga: boolean) =>
    chamar<Indicacao>('/staff/referrals/convert', {
      method: 'POST',
      body: JSON.stringify({ documento, contratoId, primeiraFaturaPaga }),
    }),

  // ---------------------------------------------------------- parceiro (§10)
  entrarComoParceiro: (email: string, senha: string) =>
    chamar<SessaoDeParceiro>('/partner/login', {
      method: 'POST',
      body: JSON.stringify({ email, senha }),
    }),

  painelDoParceiro: () => chamar<PainelDoParceiro>('/partner/panel', { comoParceiro: true }),

  cuponsDoParceiro: (oferta?: string) =>
    chamar<CupomNoParceiro[]>(`/partner/coupons${oferta ? `?oferta=${oferta}` : ''}`, {
      comoParceiro: true,
    }),

  darBaixaNoCupom: (codigo: string) =>
    chamar<CupomNoParceiro>('/partner/coupons/redeem', {
      method: 'POST',
      body: JSON.stringify({ codigo }),
      comoParceiro: true,
    }),
};
