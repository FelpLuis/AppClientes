/**
 * Redacao para log (invariantes 2 e 5 do CLAUDE.md).
 *
 * Documento e senha nao podem aparecer em log, nem por acidente dentro de um
 * objeto aninhado. Duas defesas: lista de nomes de campo e varredura por padrao
 * no texto — porque um dia alguem vai concatenar o CPF dentro de uma string.
 */

const CAMPOS_PROIBIDOS = new Set([
  'doc',
  'documento',
  'cpf',
  'cnpj',
  'doc_enc',
  'docenc',
  'senha',
  'password',
  'wifi_password',
  'wifipassword',
  'nova_senha',
  'senhaatual',
  'senha_atual',
  'senhanova',
  'senha_nova',
  'novasenha',
  'password_hash',
  'passwordhash',
  'token',
  'access_token',
  'refresh_token',
  'authorization',
  'jwt_secret',
  'field_encryption_key',
  'doc_hash_pepper',
  'otp',
  'codigo_otp',
  'mfa_secret',
  'cookie',
  'set-cookie',
]);

export const MARCA = '[redigido]';

// 11 ou 14 digitos seguidos, com ou sem pontuacao.
const PADRAO_DOC = /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b|\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g;

export function redigirTexto(texto: string): string {
  return texto.replace(PADRAO_DOC, MARCA);
}

/** URL para log: a cadastrada no Opa!Suite leva a chave da integração no caminho. */
export function redigirUrl(url: string | undefined): string | undefined {
  return url?.replace(/(\/integracoes\/opa\/mensagens\/)[^/?]+/, `$1${MARCA}`);
}

export function redigir(valor: unknown, profundidade = 0): unknown {
  if (profundidade > 8) return MARCA;
  if (typeof valor === 'string') return redigirTexto(valor);
  if (Buffer.isBuffer(valor)) return `<${valor.length} bytes>`;
  if (Array.isArray(valor)) return valor.map((v) => redigir(v, profundidade + 1));
  if (valor && typeof valor === 'object') {
    const saida: Record<string, unknown> = {};
    for (const [chave, v] of Object.entries(valor as Record<string, unknown>)) {
      saida[chave] = CAMPOS_PROIBIDOS.has(chave.toLowerCase())
        ? MARCA
        : redigir(v, profundidade + 1);
    }
    return saida;
  }
  return valor;
}
