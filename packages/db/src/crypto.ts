/**
 * Criptografia de campo (§6.3 do plano de acao).
 *
 * Dois segredos SEPARADOS, de proposito:
 *   FIELD_ENCRYPTION_KEY -> AES-256-GCM, para exibir o documento ao atendente.
 *   DOC_HASH_PEPPER      -> HMAC-SHA256, para buscar por documento sem decifrar.
 *
 * Quem vazar a chave nao consegue refazer o hash de busca; quem vazar o pepper nao
 * consegue ler o documento. Guardar os dois no mesmo lugar anula a separacao.
 */
import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const VERSAO = 1; // primeiro byte do envelope: permite trocar de algoritmo sem migrar tudo
const TAM_IV = 12;
const TAM_TAG = 16;
const TAM_CHAVE = 32;

/**
 * De onde vem a chave. Na demo, do ambiente. Em producao, do HashiCorp Vault —
 * a interface ja esta pronta para isso: basta outra implementacao.
 */
export interface KeyProvider {
  chaveDeCifra(): Buffer;
  pepper(): Buffer;
}

function lerSegredo(nome: string): Buffer {
  const bruto = process.env[nome];
  if (!bruto) {
    throw new Error(`${nome} nao esta definida. Gere com: openssl rand -base64 32`);
  }
  const buf = Buffer.from(bruto, 'base64');
  if (buf.length !== TAM_CHAVE) {
    throw new Error(`${nome} precisa ter 32 bytes em base64 (tem ${buf.length}).`);
  }
  return buf;
}

export class EnvKeyProvider implements KeyProvider {
  private cifra?: Buffer;
  private pep?: Buffer;

  chaveDeCifra(): Buffer {
    this.cifra ??= lerSegredo('FIELD_ENCRYPTION_KEY');
    return this.cifra;
  }

  pepper(): Buffer {
    this.pep ??= lerSegredo('DOC_HASH_PEPPER');
    return this.pep;
  }
}

let provedor: KeyProvider = new EnvKeyProvider();

/** Troca a origem das chaves (Vault em producao, chave fixa no teste). */
export function usarKeyProvider(novo: KeyProvider): void {
  provedor = novo;
}

/**
 * Envelope: [versao(1)][iv(12)][tag(16)][ciphertext]. O IV e aleatorio a cada
 * chamada, entao cifrar o mesmo valor duas vezes da bytes diferentes — o que
 * impede inferir "estes dois clientes tem o mesmo telefone" olhando o banco.
 */
export function encryptField(claro: string): Buffer {
  const iv = randomBytes(TAM_IV);
  const cipher = createCipheriv('aes-256-gcm', provedor.chaveDeCifra(), iv);
  const cifrado = Buffer.concat([cipher.update(claro, 'utf8'), cipher.final()]);
  return Buffer.concat([Buffer.from([VERSAO]), iv, cipher.getAuthTag(), cifrado]);
}

export function decryptField(envelope: Buffer): string {
  if (envelope.length < 1 + TAM_IV + TAM_TAG) {
    throw new Error('Envelope cifrado truncado.');
  }
  const versao = envelope[0];
  if (versao !== VERSAO) {
    throw new Error(`Versao de envelope desconhecida: ${versao}.`);
  }
  const iv = envelope.subarray(1, 1 + TAM_IV);
  const tag = envelope.subarray(1 + TAM_IV, 1 + TAM_IV + TAM_TAG);
  const cifrado = envelope.subarray(1 + TAM_IV + TAM_TAG);
  const decipher = createDecipheriv('aes-256-gcm', provedor.chaveDeCifra(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(cifrado), decipher.final()]).toString('utf8');
}

export function encryptOptional(claro: string | null | undefined): Buffer | null {
  return claro == null || claro === '' ? null : encryptField(claro);
}

export function decryptOptional(envelope: Buffer | null | undefined): string | null {
  return envelope == null ? null : decryptField(envelope);
}

/** So digitos: "123.456.789-09" e "12345678909" sao o mesmo documento. */
export function normalizarDoc(doc: string): string {
  return doc.replace(/\D/g, '');
}

/**
 * Hash de busca. Deterministico de proposito — e o que permite
 * `WHERE doc_hash = $1` sem decifrar a tabela inteira.
 */
export function hashDoc(doc: string): Buffer {
  const digitos = normalizarDoc(doc);
  if (digitos.length !== 11 && digitos.length !== 14) {
    throw new Error('Documento precisa ter 11 (CPF) ou 14 (CNPJ) digitos.');
  }
  return createHmac('sha256', provedor.pepper()).update(digitos, 'utf8').digest();
}

/** Comparacao sem vazar tempo — usada ao conferir hash vindo de fora. */
export function hashIguais(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && timingSafeEqual(a, b);
}

/** HMAC generico com o pepper (codigo de cupom, hash de aparelho). */
export function hmacComPepper(valor: string, dominio: string): Buffer {
  return createHmac('sha256', provedor.pepper()).update(`${dominio}:${valor}`, 'utf8').digest();
}

/**
 * O que o atendente ve por padrao (§6.3, minimizacao). Revelar o documento inteiro
 * exige clique, justificativa e registro em audit_log.
 */
export function mascararDoc(doc: string): string {
  const d = normalizarDoc(doc);
  if (d.length === 11) return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
  if (d.length === 14) return `**.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-**`;
  return '***';
}

/**
 * Ponte de tipos com o Prisma.
 *
 * O Prisma tipa coluna `bytea` como `Uint8Array<ArrayBuffer>`; o `Buffer` do Node e
 * `Buffer<ArrayBufferLike>`. Sao o mesmo byte em execucao e tipos incompativeis para
 * o TypeScript. Esta funcao existe so para essa fronteira — nao use no meio do
 * dominio, onde Buffer e o tipo certo.
 */
export function paraBytes(b: Buffer): Uint8Array<ArrayBuffer> {
  return new Uint8Array(b);
}
