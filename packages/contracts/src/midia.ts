import { z } from 'zod';

/**
 * Limites do §6.4. O MIME declarado aqui e uma DECLARACAO do app — a validacao de
 * verdade acontece no confirm, lendo os magic bytes do arquivo. Extensao e cabecalho
 * enviados pelo cliente sao pedido, nao prova.
 */
export const LIMITES = {
  imagem: { bytes: 25 * 1024 * 1024, mimes: ['image/jpeg', 'image/png', 'image/webp', 'image/heic'] },
  video: { bytes: 100 * 1024 * 1024, mimes: ['video/mp4', 'video/quicktime'] },
  audio: { bytes: 20 * 1024 * 1024, segundos: 600, mimes: ['audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/webm'] },
  documento: { bytes: 10 * 1024 * 1024, mimes: ['application/pdf'] },
} as const;

export const MIMES_ACEITOS = [
  ...LIMITES.imagem.mimes,
  ...LIMITES.video.mimes,
  ...LIMITES.audio.mimes,
  ...LIMITES.documento.mimes,
] as const;

export const pedirUpload = z.object({
  mime: z.enum(MIMES_ACEITOS as unknown as [string, ...string[]]),
  tamanhoBytes: z.number().int().positive().max(LIMITES.video.bytes),
  nomeOriginal: z.string().max(200).optional(),
  /**
   * Obrigatório para o atendente: o arquivo pertence à conversa do cliente, e é pelo
   * chamado — recortado pelo departamento do papel — que a API descobre de quem é.
   * O app do cliente não precisa mandar: o dono é o próprio cliente.
   */
  chamadoId: z.string().uuid().optional(),
});
export type PedirUpload = z.infer<typeof pedirUpload>;

export const uploadAutorizado = z.object({
  midiaId: z.string().uuid(),
  url: z.string().url(),
  chave: z.string(),
  expiraEmSegundos: z.number().int().positive(),
});
export type UploadAutorizado = z.infer<typeof uploadAutorizado>;

export const confirmarUpload = z.object({
  midiaId: z.string().uuid(),
  duracaoSegundos: z.number().int().positive().max(LIMITES.audio.segundos).optional(),
});
export type ConfirmarUpload = z.infer<typeof confirmarUpload>;

export const midiaConfirmada = z.object({
  id: z.string().uuid(),
  mime: z.string(),
  tamanhoBytes: z.number().int().positive(),
  sha256: z.string(),
  /** `true` quando este arquivo ja existia e foi reaproveitado (dedup por sha256). */
  jaExistia: z.boolean(),
  /** So vira `true` depois da varredura antivirus e da remocao de EXIF. */
  liberada: z.boolean(),
});
export type MidiaConfirmada = z.infer<typeof midiaConfirmada>;
