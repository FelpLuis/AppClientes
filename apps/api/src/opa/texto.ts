/**
 * Texto do Opa → texto do app. O Opa manda HTML simples (`<br>`, `<b>`, entidades);
 * a bolha do app mostra texto puro.
 */
const ENTIDADES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function textoDoOpa(html: string | null | undefined): string {
  if (!html) return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (inteira, nome: string) => {
      if (nome[0] === '#') {
        const codigo = nome[1]?.toLowerCase() === 'x' ? parseInt(nome.slice(2), 16) : parseInt(nome.slice(1), 10);
        return Number.isFinite(codigo) && codigo > 0 && codigo <= 0x10ffff ? String.fromCodePoint(codigo) : inteira;
      }
      return ENTIDADES[nome.toLowerCase()] ?? inteira;
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Nome do visitante no Opa: o atendente vê quem é e de qual chamado do app veio. */
export function nomeNoOpa(nome: string, protocolo: string): string {
  return `${nome.trim() || 'Cliente'} · App ${protocolo}`.slice(0, 120);
}

/** Limite do Webchat do Opa por arquivo (o widget recusa acima disto). */
export const LIMITE_DO_WEBCHAT_BYTES = 10 * 1024 * 1024;

const EXTENSAO: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/aac': 'aac',
  'audio/ogg': 'ogg',
  'audio/webm': 'webm',
  'application/pdf': 'pdf',
};

/** Nome do arquivo no Opa: o app não guarda o nome original, só o tipo. */
export function nomeDoArquivoParaOpa(protocolo: string, ordem: number, mime: string): string {
  return `app-${protocolo}-${ordem}.${EXTENSAO[mime] ?? 'bin'}`;
}

/** Aviso para o atendente do Opa quando o arquivo não cabe no Webchat. */
export function avisoDeArquivoGrande(mime: string, bytes: number): string {
  const mb = (bytes / 1024 / 1024).toFixed(1).replace('.', ',');
  return `📎 O cliente enviou um arquivo (${mime}, ${mb} MB) maior que o limite do Webchat. Veja no console do app.`;
}

/**
 * Endereço de download de um arquivo do Opa, como o widget do site monta
 * (`opa.js`, função de anexo). `local` em https já é o endereço pronto.
 */
export function urlDoArquivoDoOpa(
  base: string,
  objeto: { _id: string; signature: string; local?: string | null },
): string {
  if (objeto.local?.startsWith('https://')) return objeto.local.replace('/file/', '/down/');
  return `${base}/atendente/services/download/down/${encodeURIComponent(objeto._id)}?signature=${encodeURIComponent(objeto.signature)}`;
}
