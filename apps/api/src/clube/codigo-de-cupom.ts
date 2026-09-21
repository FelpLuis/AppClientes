import { randomBytes } from 'node:crypto';
import { hmacComPepper } from '@updown/db';

/**
 * Código do cupom (§10).
 *
 * `codigo = base32(HMAC(pepper, offer_id:customer_id:nonce))`, e o banco guarda
 * apenas `HMAC(pepper, codigo)`. Duas propriedades saem daí:
 *
 *  - **não dá para adivinhar.** São 50 bits do HMAC; tentar códigos no balcão do
 *    parceiro é inviável, e quem lê a tabela `coupons` inteira não consegue usar
 *    cupom nenhum, porque lá só existe o hash;
 *  - **não dá para forjar.** O código nasce de `(oferta, cliente, nonce)` com o
 *    pepper do servidor. Sem o pepper, saber a oferta e o cliente não ajuda.
 *
 * O nonce está aí para o mesmo cliente poder ter dois cupons da mesma oferta quando
 * a cota permitir — sem ele, o código seria função só do par (oferta, cliente) e os
 * dois cupons sairiam idênticos.
 */

/**
 * Base32 de Crockford sem `I`, `L`, `O` e `U`.
 *
 * O código é lido em voz alta no balcão e digitado por quem está com pressa. `0`/`O`
 * e `1`/`I` viram chamado de "meu cupom não funciona"; `U` sai para não formar
 * palavrão por acidente.
 */
const ALFABETO = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** 10 caracteres = 50 bits. Suficiente contra tentativa e erro, curto para digitar. */
const CARACTERES = 10;

function paraBase32(bytes: Buffer, quantos: number): string {
  let bits = 0;
  let acumulado = 0;
  let saida = '';
  for (const byte of bytes) {
    acumulado = (acumulado << 8) | byte;
    bits += 8;
    while (bits >= 5 && saida.length < quantos) {
      bits -= 5;
      saida += ALFABETO[(acumulado >> bits) & 31];
    }
    if (saida.length >= quantos) break;
  }
  return saida;
}

export function gerarNonce(): string {
  return randomBytes(8).toString('hex');
}

/**
 * O código que o cliente vê. Formatado em grupos porque ninguém digita dez
 * caracteres corridos sem errar: `UPD-4K9M-2XT7-PB`.
 */
export function gerarCodigoDeCupom(ofertaId: string, clienteId: string, nonce: string): string {
  const mac = hmacComPepper(`${ofertaId}:${clienteId}:${nonce}`, 'cupom-codigo');
  const bruto = paraBase32(mac, CARACTERES);
  return `UPD-${bruto.slice(0, 4)}-${bruto.slice(4, 8)}-${bruto.slice(8, 10)}`;
}

/**
 * Aceita o que o balconista digitou.
 *
 * Sem hífen, em minúscula, com espaço no meio, com o prefixo `UPD` esquecido: tudo
 * vira a mesma forma canônica. `O` vira `0` e `I`/`L` viram `1` porque é o erro que
 * a pessoa comete lendo do papel, não uma tentativa de fraude — e recusar por isso
 * gera chamado no suporte, não segurança.
 */
export function normalizarCodigo(bruto: string): string | null {
  const limpo = bruto
    .toUpperCase()
    // Só as letras que NÃO existem no alfabeto viram dígito. `Q` é caractere válido:
    // mapeá-lo para `0` destruiria códigos legítimos — foi o que aconteceu com
    // `UPD-PP99-FQF6-A8`, que virava `UPD-PP99-F0F6-A8` e não era encontrado.
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1')
    .replace(/[^0-9A-Z]/g, '')
    .replace(/^UPD/, '');

  if (limpo.length !== CARACTERES) return null;
  if ([...limpo].some((c) => !ALFABETO.includes(c))) return null;
  return `UPD-${limpo.slice(0, 4)}-${limpo.slice(4, 8)}-${limpo.slice(8, 10)}`;
}

/** O que vai para a coluna `code_hmac`. O código em claro nunca é persistido. */
export function hashDoCodigo(codigo: string): Buffer {
  return hmacComPepper(codigo, 'cupom');
}

/**
 * Conteúdo do QR.
 *
 * É o próprio código, e não uma URL: o balcão do parceiro pode estar sem internet no
 * celular, e um QR que só funciona abrindo link não serve de nada ali. Quem lê com a
 * câmera do painel recebe o mesmo texto que digitaria.
 */
export function conteudoDoQr(codigo: string): string {
  return codigo;
}
