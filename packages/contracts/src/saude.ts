import { z } from 'zod';

export const estadoDependencia = z.object({
  ok: z.boolean(),
  latenciaMs: z.number().int().nonnegative(),
  detalhe: z.string().optional(),
});
export type EstadoDependencia = z.infer<typeof estadoDependencia>;

/**
 * `GET /health`. Devolve 200 se tudo respondeu e 503 se alguma dependencia caiu —
 * o codigo HTTP e o que o orquestrador le; o corpo e o que a pessoa de plantao le.
 */
export const respostaSaude = z.object({
  status: z.enum(['ok', 'degradado']),
  versao: z.string(),
  ambiente: z.string(),
  emSegundos: z.number().nonnegative(),
  dependencias: z.object({
    postgres: estadoDependencia,
    redis: estadoDependencia,
    minio: estadoDependencia,
  }),
});
export type RespostaSaude = z.infer<typeof respostaSaude>;
