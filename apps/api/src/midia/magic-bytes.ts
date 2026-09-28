/**
 * Deteccao de tipo por assinatura do arquivo (§6.4).
 *
 * "MIME validado por magic bytes, nao pela extensao": extensao e cabecalho
 * Content-Type sao enviados pelo cliente, entao sao PEDIDO, nao prova. Um .jpg pode
 * ser um executavel; um `image/png` declarado pode ser um zip.
 *
 * Implementado aqui em vez de usar uma biblioteca porque a lista de formatos que
 * aceitamos e curta e fechada — e porque assim da para ler exatamente o que o
 * sistema considera seguro, sem seguir a cadeia de dependencia de terceiros.
 */

interface Assinatura {
  mime: string;
  /** Bytes esperados; `null` casa com qualquer byte naquela posicao. */
  bytes: (number | null)[];
  deslocamento?: number;
  /** Confirmacao extra em outro ponto do arquivo (ex.: o 'ftyp' do MP4). */
  contem?: { texto: string; ate: number };
}

const ASSINATURAS: Assinatura[] = [
  { mime: 'image/jpeg', bytes: [0xff, 0xd8, 0xff] },
  { mime: 'image/png', bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  {
    mime: 'image/webp',
    bytes: [0x52, 0x49, 0x46, 0x46, null, null, null, null, 0x57, 0x45, 0x42, 0x50],
  },
  { mime: 'image/heic', bytes: [], deslocamento: 4, contem: { texto: 'ftypheic', ate: 32 } },
  { mime: 'image/heic', bytes: [], deslocamento: 4, contem: { texto: 'ftypmif1', ate: 32 } },
  { mime: 'video/mp4', bytes: [], deslocamento: 4, contem: { texto: 'ftypisom', ate: 32 } },
  { mime: 'video/mp4', bytes: [], deslocamento: 4, contem: { texto: 'ftypmp4', ate: 32 } },
  // iso5/iso6: o que o MediaRecorder do Safari grava; dash: fragmentado. Mesmo contêiner.
  { mime: 'video/mp4', bytes: [], deslocamento: 4, contem: { texto: 'ftypiso5', ate: 32 } },
  { mime: 'video/mp4', bytes: [], deslocamento: 4, contem: { texto: 'ftypiso6', ate: 32 } },
  { mime: 'video/mp4', bytes: [], deslocamento: 4, contem: { texto: 'ftypdash', ate: 32 } },
  { mime: 'video/quicktime', bytes: [], deslocamento: 4, contem: { texto: 'ftypqt', ate: 32 } },
  { mime: 'audio/mpeg', bytes: [0x49, 0x44, 0x33] },
  { mime: 'audio/mpeg', bytes: [0xff, 0xfb] },
  { mime: 'audio/mpeg', bytes: [0xff, 0xf3] },
  { mime: 'audio/mp4', bytes: [], deslocamento: 4, contem: { texto: 'ftypM4A', ate: 32 } },
  { mime: 'audio/ogg', bytes: [0x4f, 0x67, 0x67, 0x53] },
  { mime: 'audio/webm', bytes: [0x1a, 0x45, 0xdf, 0xa3] },
  { mime: 'application/pdf', bytes: [0x25, 0x50, 0x44, 0x46] },
];

function casa(buffer: Buffer, a: Assinatura): boolean {
  if (a.bytes.length > 0) {
    const inicio = a.deslocamento ?? 0;
    if (buffer.length < inicio + a.bytes.length) return false;
    for (let i = 0; i < a.bytes.length; i += 1) {
      const esperado = a.bytes[i];
      if (esperado !== null && buffer[inicio + i] !== esperado) return false;
    }
  }
  if (a.contem) {
    const janela = buffer.subarray(0, Math.min(buffer.length, a.contem.ate)).toString('latin1');
    if (!janela.includes(a.contem.texto)) return false;
  }
  return a.bytes.length > 0 || Boolean(a.contem);
}

/** Devolve o MIME reconhecido, ou `null` se nenhum formato aceito bateu. */
export function detectarMime(buffer: Buffer): string | null {
  for (const a of ASSINATURAS) {
    if (casa(buffer, a)) return a.mime;
  }
  return null;
}

/**
 * Compara o declarado com o detectado. Aceita a diferenca entre `audio/webm` e
 * `video/webm` (mesmo contêiner Matroska) e entre HEIC e MP4 (mesma caixa ISO-BMFF),
 * porque nesses casos a assinatura e genuinamente a mesma.
 */
export function mimeCompativel(declarado: string, detectado: string): boolean {
  if (declarado === detectado) return true;
  const familia = (m: string) => m.split('/')[1];
  return familia(declarado) === familia(detectado);
}

/**
 * O tipo que fica gravado. Em regra, o detectado — o declarado é pedido, não prova.
 *
 * A exceção é o áudio em contêiner de vídeo: o AAC gravado no Android sai num MP4
 * (`ftypmp42`/`isom`) e o Opus do navegador num WebM, e pela assinatura os dois são
 * indistinguíveis de vídeo. Gravar `video/mp4` fazia o app e o console mostrarem
 * uma mensagem de voz como vídeo. Como a família já foi conferida, manter o
 * `audio/` declarado não abre nada: o conteúdo é o mesmo contêiner.
 */
export function mimeFinal(declarado: string, detectado: string): string {
  if (declarado.startsWith('audio/') && mimeCompativel(declarado, detectado)) return declarado;
  return detectado;
}

export const TAMANHO_PARA_SNIFF = 64;
