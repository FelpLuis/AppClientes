import type {
  CampanhaNoPainel,
  CriarCampanha,
  EditarCampanha,
  PedirEnvioDeImagem,
  CreditarIndicacao,
  CriarOferta,
  CriarPapel,
  CriarParceiro,
  CriarSorteio,
  CriarUsuarioDoParceiro,
  CriarPlano,
  CriarVideo,
  EditarOferta,
  EditarPapel,
  EditarParceiro,
  EditarSorteio,
  EditarPlano,
  EditarVideo,
  EnvioDeArquivo,
  IndicacaoNoPainel,
  OfertaNoPainel,
  ParceiroNoPainel,
  PedirEnvioDeArquivo,
  PlanoNoPainel,
  VideoNoPainel,
  AtendenteDoConsole,
  Chamado,
  CupomNoParceiro,
  Indicacao,
  ItemDaFila,
  LinhaDoTempoDeAuditoria,
  Mensagem,
  PainelDoParceiro,
  PapelDoConsole,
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

  chamado: (chamadoId: string) => chamar<Chamado>(`/tickets/${chamadoId}`),

  mensagens: (chamadoId: string) =>
    chamar<Mensagem[]>(`/tickets/${chamadoId}/messages?limite=100`),

  /** Marca como lidas as mensagens do cliente — o app mostra o "lida" na hora. */
  marcarLidas: (chamadoId: string, mensagemIds: string[]) =>
    chamar<{ marcadas: number }>(`/tickets/${chamadoId}/read`, {
      method: 'POST',
      body: JSON.stringify({ mensagemIds }),
    }),

  encerrar: (chamadoId: string, notaDeEncerramento?: string) =>
    chamar<Chamado>(`/tickets/${chamadoId}/close`, {
      method: 'POST',
      body: JSON.stringify({
        enviarConversaPorEmail: false,
        ...(notaDeEncerramento ? { notaDeEncerramento } : {}),
      }),
    }),

  responder: (chamadoId: string, texto: string, idNoApp: string, midiaIds: string[] = []) =>
    chamar<Mensagem>(`/tickets/${chamadoId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ ...(texto ? { texto } : {}), midiaIds, idNoApp }),
    }),

  /**
   * Anexo do atendente: presign → PUT direto no armazenamento → confirm. O arquivo
   * não passa pela API. O `chamadoId` é o que diz de quem é o arquivo — ele nasce
   * do cliente da conversa, e só de conversa do departamento de quem envia.
   */
  enviarAnexo: async (
    chamadoId: string,
    arquivo: Blob,
    mime: string,
    duracaoSegundos?: number,
  ): Promise<string> => {
    const autorizacao = await chamar<{ midiaId: string; url: string }>('/media/presign', {
      method: 'POST',
      body: JSON.stringify({ mime, tamanhoBytes: arquivo.size, chamadoId }),
    });
    const envio = await fetch(autorizacao.url, {
      method: 'PUT',
      headers: { 'content-type': mime },
      body: arquivo,
    }).catch(() => null);
    if (!envio?.ok) throw new ErroDaApi('envio', 'O arquivo não subiu. Confira a conexão e tente de novo.');
    await chamar('/media/confirm', {
      method: 'POST',
      body: JSON.stringify({
        midiaId: autorizacao.midiaId,
        ...(duracaoSegundos ? { duracaoSegundos } : {}),
      }),
    });
    return autorizacao.midiaId;
  },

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

  // -------------------------------------------- contas do console (§6.1/§6.2)

  contas: () => chamar<AtendenteDoConsole[]>('/staff/users'),

  papeisDoConsole: () => chamar<PapelDoConsole[]>('/staff/roles'),

  criarConta: (dados: { nome: string; email: string; papel: string; senha: string }) =>
    chamar<AtendenteDoConsole>('/staff/users', {
      method: 'POST',
      body: JSON.stringify(dados),
    }),

  alterarConta: (
    id: string,
    dados: { nome?: string; papel?: string; status?: 'ativo' | 'suspenso' },
  ) =>
    chamar<AtendenteDoConsole>(`/staff/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(dados),
    }),

  redefinirSenhaDaConta: (id: string, senha: string, motivo: string) =>
    chamar<AtendenteDoConsole>(`/staff/users/${id}/password`, {
      method: 'POST',
      body: JSON.stringify({ senha, motivo }),
    }),

  resetarMfaDaConta: (id: string) =>
    chamar<AtendenteDoConsole>(`/staff/users/${id}/mfa-reset`, { method: 'POST' }),

  removerConta: (id: string) => chamar<void>(`/staff/users/${id}`, { method: 'DELETE' }),

  criarPapel: (dados: CriarPapel) =>
    chamar<PapelDoConsole>('/staff/roles', { method: 'POST', body: JSON.stringify(dados) }),
  editarPapel: (chave: string, dados: EditarPapel) =>
    chamar<PapelDoConsole>(`/staff/roles/${encodeURIComponent(chave)}`, {
      method: 'PATCH',
      body: JSON.stringify(dados),
    }),
  excluirPapel: (chave: string) =>
    chamar<null>(`/staff/roles/${encodeURIComponent(chave)}`, { method: 'DELETE' }),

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

  // ------------------------------------------------ painel de administrador

  planos: () => chamar<PlanoNoPainel[]>('/staff/admin/plans'),
  criarPlano: (dados: CriarPlano) =>
    chamar<PlanoNoPainel>('/staff/admin/plans', { method: 'POST', body: JSON.stringify(dados) }),
  editarPlano: (id: string, dados: EditarPlano) =>
    chamar<PlanoNoPainel>(`/staff/admin/plans/${id}`, { method: 'PATCH', body: JSON.stringify(dados) }),
  excluirPlano: (id: string) => chamar<null>(`/staff/admin/plans/${id}`, { method: 'DELETE' }),


  videos: () => chamar<VideoNoPainel[]>('/staff/admin/videos'),
  criarVideo: (dados: CriarVideo) =>
    chamar<VideoNoPainel>('/staff/admin/videos', { method: 'POST', body: JSON.stringify(dados) }),
  editarVideo: (id: string, dados: EditarVideo) =>
    chamar<VideoNoPainel>(`/staff/admin/videos/${id}`, { method: 'PATCH', body: JSON.stringify(dados) }),
  excluirVideo: (id: string) => chamar<null>(`/staff/admin/videos/${id}`, { method: 'DELETE' }),
  pedirEnvio: (id: string, pedido: PedirEnvioDeArquivo) =>
    chamar<EnvioDeArquivo>(`/staff/admin/videos/${id}/upload`, {
      method: 'POST',
      body: JSON.stringify(pedido),
    }),

  parceiros: () => chamar<ParceiroNoPainel[]>('/staff/admin/partners'),
  criarParceiro: (dados: CriarParceiro) =>
    chamar<ParceiroNoPainel>('/staff/admin/partners', { method: 'POST', body: JSON.stringify(dados) }),
  editarParceiro: (id: string, dados: EditarParceiro) =>
    chamar<ParceiroNoPainel>(`/staff/admin/partners/${id}`, { method: 'PATCH', body: JSON.stringify(dados) }),
  criarUsuarioDoParceiro: (id: string, dados: CriarUsuarioDoParceiro) =>
    chamar<ParceiroNoPainel>(`/staff/admin/partners/${id}/users`, {
      method: 'POST',
      body: JSON.stringify(dados),
    }),
  alternarUsuarioDoParceiro: (id: string, ativo: boolean) =>
    chamar<null>(`/staff/admin/partner-users/${id}`, { method: 'PATCH', body: JSON.stringify({ ativo }) }),
  excluirParceiro: (id: string) => chamar<null>(`/staff/admin/partners/${id}`, { method: 'DELETE' }),
  excluirUsuarioDoParceiro: (id: string) =>
    chamar<null>(`/staff/admin/partner-users/${id}`, { method: 'DELETE' }),

  ofertas: () => chamar<OfertaNoPainel[]>('/staff/admin/offers'),
  criarOferta: (dados: CriarOferta) =>
    chamar<OfertaNoPainel>('/staff/admin/offers', { method: 'POST', body: JSON.stringify(dados) }),
  editarOferta: (id: string, dados: EditarOferta) =>
    chamar<OfertaNoPainel>(`/staff/admin/offers/${id}`, { method: 'PATCH', body: JSON.stringify(dados) }),
  excluirOferta: (id: string) => chamar<null>(`/staff/admin/offers/${id}`, { method: 'DELETE' }),

  indicacoesDoPainel: (status?: string) =>
    chamar<IndicacaoNoPainel[]>(`/staff/admin/referrals${status ? `?status=${status}` : ''}`),
  recusarIndicacao: (id: string, motivo: string) =>
    chamar<null>(`/staff/admin/referrals/${id}/reject`, { method: 'POST', body: JSON.stringify({ motivo }) }),
  creditarIndicacao: (id: string, dados: CreditarIndicacao) =>
    chamar<null>(`/staff/admin/referrals/${id}/credit`, { method: 'POST', body: JSON.stringify(dados) }),
  excluirIndicacao: (id: string) => chamar<null>(`/staff/admin/referrals/${id}`, { method: 'DELETE' }),

  criarSorteio: (dados: CriarSorteio) =>
    chamar<SorteioNoConsole>('/staff/admin/raffles', { method: 'POST', body: JSON.stringify(dados) }),
  editarSorteio: (id: string, dados: EditarSorteio) =>
    chamar<SorteioNoConsole>(`/staff/admin/raffles/${id}`, { method: 'PATCH', body: JSON.stringify(dados) }),
  excluirSorteio: (id: string) => chamar<null>(`/staff/admin/raffles/${id}`, { method: 'DELETE' }),

  // ------------------------------------------------ campanhas da home do app
  campanhas: () => chamar<CampanhaNoPainel[]>('/staff/admin/campaigns'),
  criarCampanha: (dados: CriarCampanha) =>
    chamar<CampanhaNoPainel>('/staff/admin/campaigns', { method: 'POST', body: JSON.stringify(dados) }),
  editarCampanha: (id: string, dados: EditarCampanha) =>
    chamar<CampanhaNoPainel>(`/staff/admin/campaigns/${id}`, { method: 'PATCH', body: JSON.stringify(dados) }),
  excluirCampanha: (id: string) => chamar<null>(`/staff/admin/campaigns/${id}`, { method: 'DELETE' }),
  pedirEnvioDaImagem: (id: string, pedido: PedirEnvioDeImagem) =>
    chamar<EnvioDeArquivo>(`/staff/admin/campaigns/${id}/image`, {
      method: 'POST',
      body: JSON.stringify(pedido),
    }),
};
