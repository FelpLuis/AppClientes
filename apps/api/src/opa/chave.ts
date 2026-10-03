import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * Confere a chave que vem no caminho da URL cadastrada no Opa!Suite.
 *
 * O campo "API de envio de mensagens" do Opa só aceita uma URL: não há onde pôr
 * cabeçalho nem segredo de assinatura. A chave no caminho é o que dá para fazer.
 * Os dois lados passam por SHA-256 antes de comparar, para o tamanho da chave
 * recebida não mudar o tempo da comparação.
 */
export function chaveConfere(esperada: string, recebida: string | undefined): boolean {
  if (!esperada || !recebida) return false;
  const a = createHash('sha256').update(esperada).digest();
  const b = createHash('sha256').update(recebida).digest();
  return timingSafeEqual(a, b);
}

const CABECALHOS_OMITIDOS = new Set(['authorization', 'cookie', 'proxy-authorization']);

/** Cabeçalhos da chamada, sem credencial, para descobrir como o Opa se identifica. */
export function cabecalhosSemCredencial(
  cabecalhos: Record<string, string | string[] | undefined>,
): Record<string, string> {
  const saida: Record<string, string> = {};
  for (const [k, v] of Object.entries(cabecalhos)) {
    if (v === undefined) continue;
    saida[k] = CABECALHOS_OMITIDOS.has(k.toLowerCase()) ? '[omitido]' : String(v).slice(0, 500);
  }
  return saida;
}
