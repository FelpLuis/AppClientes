import { z } from 'zod';

/**
 * Vocabulario compartilhado entre API, console e app. Um unico lugar define os
 * valores validos — o banco tem o mesmo CHECK, e as duas listas precisam combinar.
 */

export const canalAtendimento = z.enum([
  'vendas',
  'indicacoes',
  'suporte',
  'financeiro',
  'sac',
  'cancelamento',
]);
export type CanalAtendimento = z.infer<typeof canalAtendimento>;

export const ROTULO_CANAL: Record<CanalAtendimento, string> = {
  vendas: 'Vendas',
  indicacoes: 'Indique e ganhe',
  suporte: 'Suporte tecnico',
  financeiro: 'Financeiro',
  sac: 'Fale com a diretoria',
  cancelamento: 'Cancelamento',
};

export const statusTicket = z.enum(['aberto', 'em_atendimento', 'aguardando_cliente', 'fechado']);
export type StatusTicket = z.infer<typeof statusTicket>;

export const subtipoSac = z.enum(['elogio', 'sugestao', 'insatisfacao']);
export type SubtipoSac = z.infer<typeof subtipoSac>;

export const tipoRemetente = z.enum(['customer', 'staff', 'ai', 'system']);
export type TipoRemetente = z.infer<typeof tipoRemetente>;

export const tipoMensagem = z.enum(['texto', 'midia', 'sistema', 'cartao_acao']);
export type TipoMensagem = z.infer<typeof tipoMensagem>;

export const acaoAparelho = z.enum(['reboot', 'wifi_password', 'wifi_ssid', 'diagnostico']);
export type AcaoAparelho = z.infer<typeof acaoAparelho>;

export const statusAcaoAparelho = z.enum(['queued', 'running', 'done', 'failed', 'timeout']);
export type StatusAcaoAparelho = z.infer<typeof statusAcaoAparelho>;

export const statusContrato = z.enum(['ativo', 'bloqueado', 'suspenso', 'cancelado']);
export type StatusContrato = z.infer<typeof statusContrato>;

export const tipoDocumento = z.enum(['CPF', 'CNPJ']);
export type TipoDocumento = z.infer<typeof tipoDocumento>;

export const plataforma = z.enum(['android', 'ios', 'web']);
export type Plataforma = z.infer<typeof plataforma>;

export const tipoConsentimento = z.enum(['marketing', 'sorteio', 'midia', 'privacidade']);
export type TipoConsentimento = z.infer<typeof tipoConsentimento>;

/**
 * Toda tela que mostra dado vindo de adaptador falso recebe este selo.
 * Um diretor nunca pode confundir fatura de mentira com fatura real.
 */
export const SELO_DEMO = 'DEMO' as const;
