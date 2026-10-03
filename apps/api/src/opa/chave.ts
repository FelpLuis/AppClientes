import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * Confere um segredo que vem do Opa!Suite: a chave no caminho da URL cadastrada lá
 * (o campo só aceita uma URL, sem cabeçalho) e o `x-signature` da integração.
 * Os dois lados passam por SHA-256 antes de comparar, para o tamanho do valor
 * recebido não mudar o tempo da comparação.
 */
export function chaveConfere(esperada: string, recebida: string | undefined): boolean {
  if (!esperada || !recebida) return false;
  const a = createHash('sha256').update(esperada).digest();
  const b = createHash('sha256').update(recebida).digest();
  return timingSafeEqual(a, b);
}
