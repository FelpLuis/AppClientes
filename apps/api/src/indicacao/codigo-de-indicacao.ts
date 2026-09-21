
import { hmacComPepper } from '@updown/db';

/**
 * Código de indicação (§12): `UPD-J4K9`.
 *
 * Quatro caracteres, e isso é uma decisão, não descuido. O código é **ditado ao
 * telefone e digitado por quem está com pressa** — não é segredo. Quem adivinhar o
 * código de outro assinante não ganha nada: ele apenas credita a indicação na conta
 * errada, e o antifraude (mesmo documento, mesmo endereço, mesmo aparelho) continua
 * valendo. O que precisa ser imprevisível é o cupom, não isto.
 *
 * O código é **derivado** do id do cliente, não sorteado: assim ele é estável entre
 * reinstalações do app, não precisa de coluna reservada e nunca colide sem que o
 * banco avise — `referrals.code` é UNIQUE.
 */

/** Sem `I`, `L`, `O`, `U` e sem dígitos que se confundem com letra. */
const ALFABETO = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
const TAMANHO = 4;

export function codigoDeIndicacao(clienteId: string, tentativa = 0): string {
  const mac = hmacComPepper(`${clienteId}:${tentativa}`, 'indicacao');
  let saida = '';
  for (let i = 0; i < TAMANHO; i += 1) {
    saida += ALFABETO[mac[i]! % ALFABETO.length];
  }
  return `UPD-${saida}`;
}

/** Aceita minúscula, sem prefixo e com espaço. O mesmo cuidado do cupom. */
export function normalizarCodigoDeIndicacao(bruto: string): string | null {
  const limpo = bruto
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/^UPD/, '');
  if (limpo.length !== TAMANHO) return null;
  if ([...limpo].some((c) => !ALFABETO.includes(c))) return null;
  return `UPD-${limpo}`;
}

/**
 * Hash do endereço, para o antifraude comparar "mesma casa" sem guardar endereço.
 *
 * A normalização é agressiva de propósito: "Rua das Flores, 120 - Apto 3" e "R. das
 * Flores 120 apto 3" são a mesma casa, e um antifraude que não vê isso não serve para
 * nada. Perder alguns casos legítimos ("Bloco A" e "Bloco B" no mesmo número) é o
 * preço — e por isso o endereço sozinho não nega: ele entra junto dos outros sinais.
 */
export function hashDeEndereco(endereco: string): Buffer {
  return hmacComPepper(normalizarEndereco(endereco), 'endereco');
}

export function normalizarEndereco(endereco: string): string {
  return endereco
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\b(rua|r|avenida|av|travessa|tv|alameda|al|rodovia|br)\b\.?/g, '')
    .replace(/\b(apto|ap|apartamento|casa|cs|bloco|bl|n|no|numero)\b\.?/g, '')
    .replace(/[^a-z0-9]/g, '');
}
