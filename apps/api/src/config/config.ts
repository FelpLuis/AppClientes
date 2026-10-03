import { z } from 'zod';
import { RedeDaUpdown } from '../velocidade/rede-da-updown';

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
  // 0.0.0.0 em desenvolvimento, para o celular na rede local alcançar a API. No
  // servidor é 127.0.0.1: quem fala com a internet é o Caddy, com HTTPS.
  HOST: z.string().min(1).default('0.0.0.0'),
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

  // Segundo fator do console. Desligado por decisao do negocio para a demonstracao:
  // a aprovacao acontece com um diretor digitando `admin`/`admin` no telao, e um
  // codigo de 30 s no meio disso trava a apresentacao. O caminho do TOTP continua
  // inteiro no codigo, atras desta chave.
  //
  // TODO(seguranca): `STAFF_MFA=true` antes de qualquer ambiente compartilhado —
  // quem entra no console le a conversa dos assinantes do departamento dele, e o
  // administrador le a de todos. A conta `admin` sai junto.
  STAFF_MFA: booleanoDeEnv(false),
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
  // Tem de ser o link gerado pelo Perfil da Empresa ("Pedir avaliacoes"), no formato
  // https://g.page/r/<codigo>/review, ou
  // https://search.google.com/local/writereview?placeid=<place_id>. Um codigo
  // inventado cai na pesquisa do Google em vez da tela de avaliacao. Vazio = o
  // convite nao aparece no app.
  URL_AVALIACAO_GOOGLE: z
    .string()
    .default('')
    .refine(
      (v) =>
        v === '' ||
        /^https:\/\/g\.page\/r\/[A-Za-z0-9_-]+\/review\/?$/.test(v) ||
        /^https:\/\/search\.google\.com\/local\/writereview\?placeid=[A-Za-z0-9_-]+$/.test(v),
      'URL_AVALIACAO_GOOGLE precisa ser o link de avaliacao do Perfil da Empresa no Google',
    ),
  URL_SITE: z.string().url().default('https://www.updowntelecom.com.br'),

  // --- Integracoes (§3.3) ---
  // Webservice v1 do IXC, caminho completo, e o token do painel no formato
  // `<id>:<chave>`. A partida exige os dois (a conferencia esta logo abaixo do
  // esquema).
  IXC_BASE_URL: z.string().default(''),
  IXC_TOKEN: z.string().default(''),
  // Login do app conferido no IXC a cada entrada, por decisao do negocio. E uma
  // excecao consciente ao §3.3 ("nenhuma chamada externa no ciclo de request"):
  // com o IXC fora do ar, ninguem entra. Por isso o tempo limite e curto — melhor
  // "nao conseguimos agora, tente de novo" em 6 s do que o cliente olhando para
  // uma roda por meio minuto.
  IXC_LOGIN_TIMEOUT_MS: z.coerce.number().int().positive().default(6000),
  // Desbloqueio de confianca: ESCRITA no ERP de quem fatura. Decisao do negocio em
  // 23/09/2026: o IXC manda nas regras (prazo e limite), e o app so oferece o
  // desbloqueio para contrato bloqueado.
  // O desbloqueio levou 5,3 s medido em producao; 20 s cobre o pior caso sem deixar
  // o cliente olhando uma roda por um minuto.
  IXC_ACAO_TIMEOUT_MS: z.coerce.number().int().positive().default(20000),
  // NBI do GenieACS (a porta 7557, nao a 3000 da interface web) e a credencial
  // Basic, quando houver. Muita instalacao deixa o NBI sem autenticacao atras do
  // firewall: usuario vazio significa "sem cabecalho Authorization", nao "usuario
  // em branco". A partida exige o endereco (a conferencia esta logo abaixo do
  // esquema).
  GENIEACS_BASE_URL: z.string().default(''),
  GENIEACS_USER: z.string().default(''),
  GENIEACS_PASSWORD: z.string().default(''),
  // Abaixo dos 10 s do disjuntor de proposito: o timeout de dentro precisa estourar
  // primeiro para o erro dizer "o ACS nao respondeu", e nao "o circuito abriu".
  GENIEACS_TIMEOUT_MS: z.coerce.number().int().positive().default(8000),
  // Quanto tempo sem `_lastInform` ja conta como aparelho fora do ar. O GenieACS
  // nao guarda um booleano "online": guarda quando o aparelho falou pela ultima
  // vez, e quem decide o que e "faz tempo" e quem configurou o `informInterval`.
  // 15 min cobre o intervalo de 5 min que a maioria das ONUs usa, com folga para
  // dois informes perdidos.
  GENIEACS_OFFLINE_APOS_MINUTOS: z.coerce.number().int().positive().default(15),
  // O mapa contrato → aparelho vive no Redis para nao consultar IXC e ACS de novo
  // a cada toque de botao. Uma hora: trocar a ONU de um cliente e raro, e o pior
  // caso de um mapa velho e um "nao achamos seu aparelho" que se conserta sozinho
  // na hora seguinte.
  GENIEACS_CACHE_SEGUNDOS: z.coerce.number().int().nonnegative().default(3600),
  // Instancias de WLANConfiguration (TR-098) que recebem a senha nova. O padrao
  // `1,5` e a rede principal de 2,4 GHz e a de 5 GHz na ZTE de banda dupla: as
  // instancias 2 a 4 e 6 a 8 sao as redes de convidado, que o cliente nao pediu
  // para mexer. Firmware que mapeia diferente se conserta aqui, sem recompilar.
  GENIEACS_WLAN_INSTANCIAS: z
    .string()
    .default('1,5')
    .transform((v) => v.split(',').map((n) => n.trim()).filter(Boolean)),
  // O mesmo, para aparelho que responde em TR-181: um AccessPoint por faixa.
  GENIEACS_WIFI_ACCESSPOINTS: z
    .string()
    .default('1,2')
    .transform((v) => v.split(',').map((n) => n.trim()).filter(Boolean)),
  // Potencia optica da ONU. Vazio por padrao e de propOsito: o caminho e a unidade
  // mudam por fabricante, e numero errado com cara de certo e pior que numero
  // nenhum. Veja `sinalDe()` em genieacs.real.ts.
  // TODO(negocio): confirmar caminho e unidade com quem opera a OLT.
  GENIEACS_CAMINHO_SINAL: z.string().default(''),
  // Para base que guarda decimos (10) ou centesimos (100) de dBm.
  GENIEACS_SINAL_DIVISOR: z.coerce.number().positive().default(1),

  // Motivo de a ONU estar fora do ar (LOS ou falta de energia), do modulo fibra do
  // IXC. Campo vazio desliga: a home diz so "sem conexao". Veja `ixc.fibra.ts`.
  // TODO(negocio): confirmar tabela, campo e valores no IXC.
  IXC_FIBRA_TABELA: z.string().default('radpop_radio_cliente_fibra'),
  IXC_FIBRA_CAMPO_STATUS: z.string().default(''),

  // Chat do NOC (whatsapp.html do sistema do NOC): os chamados do app entram lá como
  // o canal `updown_app`, e o atendente responde de lá. Os dois vazios = desligado, e
  // o app atende só pelo console próprio. O segredo é o mesmo UPDOWN_APP_SEGREDO do
  // `noc.env`; gere com: openssl rand -hex 32
  NOC_URL: z
    .string()
    .default('')
    .refine((v) => v === '' || /^https?:\/\//.test(v), 'NOC_URL precisa começar com http(s)://')
    .transform((v) => v.replace(/\/+$/, '')),
  NOC_SEGREDO: z
    .string()
    .default('')
    .refine((v) => v === '' || v.length >= 32, 'NOC_SEGREDO curto demais (mínimo 32 caracteres)'),
  NOC_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),

  // Webchat do Opa!Suite → "Integrar aplicativo próprio": o Opa chama a nossa "API de
  // envio de mensagens" a cada mensagem do atendente. A chave vai no caminho da URL
  // cadastrada lá (o campo só aceita uma URL). Vazio = rota desligada (503).
  // Gere com: openssl rand -hex 32
  OPA_CHAVE_ENTRADA: z
    .string()
    .default('')
    .refine((v) => v === '' || v.length >= 32, 'OPA_CHAVE_ENTRADA curta demais (mínimo 32 caracteres)'),
  // Endereço do Opa e o canal Webchat onde o app entra como visitante (o token que
  // aparece no código de instalação do Webchat). O "token segurança" da integração é o
  // que o Opa manda em `x-signature` a cada chamada. Os três vazios = app fora do Opa.
  OPA_URL: z
    .string()
    .default('')
    .refine((v) => v === '' || /^https:\/\//.test(v), 'OPA_URL precisa começar com https://')
    .transform((v) => v.replace(/\/+$/, '')),
  OPA_WEBCHAT_CANAL: z.string().default(''),
  OPA_WEBCHAT_SEGURANCA: z.string().default(''),
  OPA_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
  // Token de um usuário do Opa com perfil de permissões tipo API (cadastro de usuários).
  // Usado só para ler o status do atendimento: é assim que o app sabe que o atendente
  // encerrou lá. Vazio = o encerramento no Opa não fecha o chamado no app.
  OPA_TOKEN: z.string().default(''),

  // Notificação na aba do celular (Firebase Cloud Messaging, API HTTP v1). Caminho do
  // JSON da conta de serviço do projeto Firebase (Configurações do projeto → Contas de
  // serviço → Gerar nova chave privada). É segredo: fica no servidor, fora do git.
  // Vazio = desligado; o app ainda avisa pelo socket enquanto estiver aberto.
  FCM_CREDENCIAL: z.string().default(''),
  FCM_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),

  // Tela "Caiu para todo mundo?": o servidor verifica WhatsApp, Instagram, YouTube e
  // outros a cada minuto, de dentro da rede. Desligue onde o servidor nao tem saida
  // para a internet (a tela passa a mostrar "sem dados", com os links do Downdetector).
  CHECAGEM_DE_SERVICOS: booleanoDeEnv(true),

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
  // Faixas da rede da UpDown (publicas, CGNAT e internas), para o "Meu Wi-Fi" do app
  // dizer se o Wi-Fi em que o cliente esta e o nosso. Vazio = o app so diz Wi-Fi ou 4G.
  // TODO(negocio): a Operacao confirma a lista completa de blocos e pools de CGNAT.
  REDE_UPDOWN_CIDRS: z
    .string()
    .default('')
    .transform((v) => v.split(',').map((c) => c.trim()).filter(Boolean))
    .superRefine((cidrs, ctx) => {
      try {
        new RedeDaUpdown(cidrs);
      } catch (e) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: (e as Error).message });
      }
    }),
  CORS_ORIGENS: z
    .string()
    .default('http://localhost:5000,http://127.0.0.1:5000,http://localhost:3002')
    .transform((v) => v.split(',').map((o) => o.trim()).filter(Boolean)),
})
  // Sem endereco ou sem token a API subiria prometendo o que nao entrega: o cliente
  // digita a senha e recebe "nao conseguimos agora" para sempre. Melhor nao subir.
  // O GenieACS entra na mesma regra; o aparelho e achado pelo login PPPoE, que vem
  // do IXC, entao os dois andam juntos.
  .superRefine((c, ctx) => {
    for (const chave of ['IXC_BASE_URL', 'IXC_TOKEN', 'GENIEACS_BASE_URL'] as const) {
      if (!c[chave]) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: [chave], message: 'obrigatorio' });
      }
    }
    // Metade configurada é o pior caso: ou o app manda e o NOC recusa a assinatura,
    // ou o NOC responde para um endereço que ninguém escuta.
    if (Boolean(c.NOC_URL) !== Boolean(c.NOC_SEGREDO)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [c.NOC_URL ? 'NOC_SEGREDO' : 'NOC_URL'],
        message: 'NOC_URL e NOC_SEGREDO andam juntos: preencha os dois ou nenhum',
      });
    }
    // Metade do Opa configurada: ou a mensagem sai e a resposta não tem por onde
    // voltar, ou a resposta chega e ninguém confere quem mandou.
    const opa = [c.OPA_URL, c.OPA_WEBCHAT_CANAL, c.OPA_WEBCHAT_SEGURANCA, c.OPA_CHAVE_ENTRADA];
    if (opa.some(Boolean) && !opa.every(Boolean)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['OPA_URL'],
        message:
          'OPA_URL, OPA_WEBCHAT_CANAL, OPA_WEBCHAT_SEGURANCA e OPA_CHAVE_ENTRADA andam juntos: preencha todos ou nenhum',
      });
    }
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
