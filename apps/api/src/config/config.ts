import { z } from 'zod';

/**
 * Configuracao validada na PARTIDA, nao no primeiro uso.
 *
 * Sem isto, um FIELD_ENCRYPTION_KEY ausente so aparece quando o primeiro cliente
 * tenta entrar — em producao, as 20h de uma sexta. Falhar cedo e barulhento e
 * melhor do que falhar tarde e silencioso.
 */
const chaveBase64de32Bytes = z
  .string()
  .refine((v) => Buffer.from(v, 'base64').length === 32, {
    message: 'precisa ser 32 bytes em base64 (gere com: openssl rand -base64 32)',
  });

export const esquemaConfig = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  APP_URL: z.string().url().default('http://localhost:3000'),

  DATABASE_URL: z.string().min(1),
  // A API conecta pelo papel restrito: e o que faz a RLS valer alguma coisa (§6.2).
  DATABASE_URL_APP: z.string().min(1),
  REDIS_URL: z.string().min(1),

  S3_ENDPOINT: z.string().url(),
  S3_BUCKET_MEDIA: z.string().min(1).default('media'),
  S3_BUCKET_VIDEO: z.string().min(1).default('video'),
  MINIO_ROOT_USER: z.string().min(1),
  MINIO_ROOT_PASSWORD: z.string().min(1),

  FIELD_ENCRYPTION_KEY: chaveBase64de32Bytes,
  DOC_HASH_PEPPER: chaveBase64de32Bytes,
  JWT_SECRET: z.string().min(32, 'JWT_SECRET curto demais (minimo 32 caracteres)'),
});

export type Config = z.infer<typeof esquemaConfig>;

let cache: Config | undefined;

export function carregarConfig(fonte: NodeJS.ProcessEnv = process.env): Config {
  const r = esquemaConfig.safeParse(fonte);
  if (!r.success) {
    const problemas = r.error.issues
      .map((i) => `  ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(
      `Configuracao invalida — a API nao sobe assim:\n${problemas}\n\n` +
        'Copie .env.example para .env e rode scripts/bootstrap.ps1.',
    );
  }
  cache = r.data;
  return r.data;
}

export function config(): Config {
  if (!cache) throw new Error('carregarConfig() ainda nao foi chamada.');
  return cache;
}

export const TOKEN_CONFIG = 'CONFIG_APP';
