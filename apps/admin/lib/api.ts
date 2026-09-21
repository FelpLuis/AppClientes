import type {
  ItemDaFila,
  LinhaDoTempoDeAuditoria,
  Mensagem,
  SessaoDeAtendente,
} from '@updown/contracts';

const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';
const CHAVE_DA_SESSAO = 'updown.console.sessao';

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

async function chamar<T>(caminho: string, opcoes: RequestInit = {}): Promise<T> {
  const sessao = sessaoGuardada();
  const resposta = await fetch(`${BASE}${caminho}`, {
    ...opcoes,
    headers: {
      'content-type': 'application/json',
      ...(sessao ? { authorization: `Bearer ${sessao.accessToken}` } : {}),
      ...opcoes.headers,
    },
  });

  if (resposta.status === 401) {
    esquecerSessao();
    if (typeof window !== 'undefined') window.location.href = '/entrar';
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
};
