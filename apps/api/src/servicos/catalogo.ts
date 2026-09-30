/**
 * Os serviços da tela "Caiu para todo mundo?" e como cada um é verificado.
 *
 * `checagem`: um GET no endereço, de dentro da rede da UpDown. Qualquer resposta HTTP
 * abaixo de 500 conta como "no ar" — inclusive 403 de proteção contra robô e 302 para
 * a tela de login: o que se pergunta é se o serviço está de pé, não se ele gosta de
 * nós. 5xx, tempo esgotado e erro de rede contam como falha.
 *
 * `oficial`: a página de status que o próprio serviço publica no formato Atlassian
 * Statuspage (`/api/v2/status.json`), feita para ser consultada assim.
 *
 * A ordem é a da tela: os mais usados primeiro.
 */
export type Verificacao =
  | { tipo: 'checagem'; url: string }
  | { tipo: 'oficial'; url: string };

export interface ServicoMonitorado {
  id: string;
  nome: string;
  verificacao: Verificacao;
}

export const CATALOGO: readonly ServicoMonitorado[] = [
  { id: 'whatsapp', nome: 'WhatsApp', verificacao: { tipo: 'checagem', url: 'https://web.whatsapp.com/' } },
  { id: 'instagram', nome: 'Instagram', verificacao: { tipo: 'checagem', url: 'https://www.instagram.com/' } },
  { id: 'youtube', nome: 'YouTube', verificacao: { tipo: 'checagem', url: 'https://www.youtube.com/generate_204' } },
  { id: 'netflix', nome: 'Netflix', verificacao: { tipo: 'checagem', url: 'https://www.netflix.com/' } },
  { id: 'google', nome: 'Google', verificacao: { tipo: 'checagem', url: 'https://www.google.com/generate_204' } },
  { id: 'facebook', nome: 'Facebook', verificacao: { tipo: 'checagem', url: 'https://www.facebook.com/' } },
  { id: 'tiktok', nome: 'TikTok', verificacao: { tipo: 'checagem', url: 'https://www.tiktok.com/' } },
  { id: 'discord', nome: 'Discord', verificacao: { tipo: 'oficial', url: 'https://discordstatus.com/api/v2/status.json' } },
  {
    id: 'epicgames',
    nome: 'Epic Games / Fortnite',
    verificacao: { tipo: 'oficial', url: 'https://status.epicgames.com/api/v2/status.json' },
  },
  { id: 'steam', nome: 'Steam', verificacao: { tipo: 'checagem', url: 'https://store.steampowered.com/' } },
];
