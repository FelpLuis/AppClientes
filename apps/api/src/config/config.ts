import { z } from 'zod';

/**
 * Configuracao validada na PARTIDA, nao no primeiro uso.
 *
 * ARMADILHA: nunca chame config() no escopo de modulo nem dentro de um decorator.
 * Os dois sao avaliados no momento do import, ANTES de carregarConfig() rodar no
 * main.ts, e a API nao sobe. Use fabrica (forRootAsync, useFactory) ou funcao.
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

/**
 * Booleano de variavel de ambiente.
 *
 * `z.coerce.boolean()` NAO serve aqui: ele aplica `Boolean(valor)`, e em JavaScript
 * a string 'false' e verdadeira. Uma bandeira que trava o sorteio por falta de
 * autorizacao legal lendo como ligada e exatamente o erro que nao pode acontecer.
 */
function booleanoDeEnv(padrao: boolean) {
  return z
    .string()
    .optional()
    .transform((v) => {
      if (v === undefined || v.trim() === '') return padrao;
      return ['true', '1', 'sim', 'yes', 'on'].includes(v.trim().toLowerCase());
    });
}

function paraSegundos(ttl: string): number {
  const n = Number.parseInt(ttl, 10);
  if (!Number.isFinite(n)) return 900;
  if (ttl.endsWith('m')) return n * 60;
  if (ttl.endsWith('h')) return n * 3600;
  if (ttl.endsWith('d')) return n * 86400;
  return n;
}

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
  // Aceita '15m'/'2h'/'30d' no .env porque gente le isso melhor que 900,
  // e entrega segundos para o codigo.
  JWT_ACCESS_TTL: z.string().default('15m').transform(paraSegundos),
  // Sessao do atendente e mais curta: o console fica aberto em maquina compartilhada
  // de operacao, e quem senta na cadeira depois nao herda o acesso.
  JWT_STAFF_TTL: z.string().default('8h').transform(paraSegundos),
  JWT_REFRESH_TTL_DIAS: z.coerce.number().int().positive().default(30),

  SMTP_HOST: z.string().min(1).default('localhost'),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  EMAIL_REMETENTE: z.string().default('atendimento@updown.net.br'),

  // Em dev o codigo e fixo e vai para o Mailpit. Em producao, provedor de SMS.
  OTP_DEV_FIXED_CODE: z.string().regex(/^[0-9]{6}$/, 'O codigo de demonstracao tem 6 digitos.').default('000000'),
  OTP_RATE_LIMIT_PER_HOUR: z.coerce.number().int().positive().default(5),
  OTP_TTL_SEGUNDOS: z.coerce.number().int().positive().default(600),
  OTP_MAX_TENTATIVAS: z.coerce.number().int().positive().default(5),

  CUSTOMER_HISTORY_DAYS: z.coerce.number().int().positive().default(90),
  SLA_CNPJ_MINUTOS: z.coerce.number().int().positive().default(5),
  SLA_PADRAO_MINUTOS: z.coerce.number().int().positive().default(60),

  // Travado ate existir autorizacao legal previa para o sorteio (§9.3 do plano).
  //
  // Nao basta ligar esta bandeira: o sorteio tambem precisa ter `simulated = false` e
  // o numero da autorizacao gravado. Uma variavel de ambiente sozinha nao pode
  // transformar uma demonstracao em promocao comercial valendo de verdade.
  RAFFLE_LIVE: booleanoDeEnv(false),

  // Onde mora a pagina publica de verificacao do sorteio. E o console (Next.js) que
  // a serve: ela precisa abrir para quem NAO e cliente, sem app e sem login.
  PUBLIC_WEB_URL: z.string().url().default('http://localhost:3002'),

  // --- Indique e ganhe (§12) ---
  // TODO(negocio): valor sugerido, pendente de confirmacao do Comercial.
  REFERRAL_REWARD_CENTS: z.coerce.number().int().positive().default(5000),
  REFERRAL_MAX_PER_MONTH: z.coerce.number().int().positive().default(10),

  // Acesso ao video privado (§11). Minutos, nao horas: um link de HLS que vale uma
  // hora acaba em grupo de WhatsApp, e o player renova sozinho quando precisa.
  VIDEO_TOKEN_TTL_SEGUNDOS: z.coerce.number().int().positive().default(300),

  // Avaliacao no Google, so depois de atendimento resolvido com CSAT positivo (§11).
  URL_AVALIACAO_GOOGLE: z
    .string()
    .url()
    .default('https://g.page/r/updown-internet/review'),
  URL_SITE: z.string().url().default('https://updown.net.br'),

  // --- Integracoes (§3.3) ---
  // `mock` ate existir credencial de homologacao. O modo `real` so passa quando a
  // implementacao existir; ate la, subir com ele e prometer o que nao entregamos.
  IXC_MODE: z.enum(['mock', 'real']).default('mock'),
  GENIEACS_MODE: z.enum(['mock', 'real']).default('mock'),

  // Latencia e falha simuladas do adaptador falso. Nao sao enfeite: e com elas que
  // a UI mostra estado de espera e caminho de erro antes de existir integracao real.
  MOCK_LATENCY_MS_MIN: z.coerce.number().int().nonnegative().default(800),
  MOCK_LATENCY_MS_MAX: z.coerce.number().int().nonnegative().default(2500),
  MOCK_FAILURE_RATE: z.coerce.number().min(0).max(1).default(0.1),

  // --- Regras da liberacao de 48 h (§4.3) ---
  // TODO(negocio): numeros sugeridos, pendentes de confirmacao do Financeiro.
  TRUST_RELEASE_HOURS: z.coerce.number().int().positive().default(48),
  TRUST_RELEASE_MAX_PER_YEAR: z.coerce.number().int().positive().default(3),
  TRUST_RELEASE_COOLDOWN_DAYS: z.coerce.number().int().nonnegative().default(30),

  // Reiniciar aparelho derruba a conexao: 1 por 15 min e o suficiente para quem
  // precisa e pouco para quem esta so testando o botao.
  REBOOT_COOLDOWN_MINUTOS: z.coerce.number().int().positive().default(15),

  // Origens que podem chamar a API pelo navegador. Lista explicita, nunca "*":
  // com "*" qualquer pagina aberta pelo cliente conversaria com a API em nome dele.
  CORS_ORIGENS: z
    .string()
    .default('http://localhost:5000,http://127.0.0.1:5000,http://localhost:3002')
    .transform((v) => v.split(',').map((o) => o.trim()).filter(Boolean)),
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
