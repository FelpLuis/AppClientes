/**
 * Percorre os criterios de aceite da sessao 5 contra a API de verdade.
 *
 *   pnpm tsx scripts/verificar-engajamento.ts
 *
 * Nao e substituto de teste automatizado: e o roteiro da demonstracao, executavel.
 * Ele resgata cupom, da baixa no painel do parceiro, esbarra na cota, conduz o
 * sorteio pelos quatro passos, RECALCULA o vencedor por fora e confere que o parceiro
 * nao le `customers`.
 *
 * Roda contra o banco e a API locais. Recusa NODE_ENV=production.
 */
import 'dotenv/config';
import { createHash, createHmac } from 'node:crypto';
import { PrismaClient } from '../packages/db/src';
import { decryptField } from '../packages/db/src/crypto';

const API = process.env.API_URL ?? 'http://localhost:3000';

let passou = 0;
let falhou = 0;

function ok(titulo: string, detalhe = ''): void {
  passou += 1;
  console.log(`  ✓ ${titulo}${detalhe ? ` — ${detalhe}` : ''}`);
}

function nok(titulo: string, detalhe: string): void {
  falhou += 1;
  console.log(`  ✗ ${titulo} — ${detalhe}`);
}

function conferir(titulo: string, condicao: boolean, detalhe = ''): void {
  if (condicao) ok(titulo, detalhe);
  else nok(titulo, detalhe || 'nao bateu');
}

interface Resposta<T> {
  status: number;
  corpo: T;
}

async function chamar<T>(
  caminho: string,
  opcoes: { metodo?: string; corpo?: unknown; token?: string } = {},
): Promise<Resposta<T>> {
  const r = await fetch(`${API}${caminho}`, {
    method: opcoes.metodo ?? 'GET',
    headers: {
      'content-type': 'application/json',
      ...(opcoes.token ? { authorization: `Bearer ${opcoes.token}` } : {}),
    },
    body: opcoes.corpo ? JSON.stringify(opcoes.corpo) : undefined,
  });
  const texto = await r.text();
  let corpo: unknown = texto;
  try {
    corpo = JSON.parse(texto);
  } catch {
    /* CSV e m3u8 voltam como texto */
  }
  return { status: r.status, corpo: corpo as T };
}

/**
 * Limpa o contador de tentativas do OTP no Redis.
 *
 * O limite e de 5 pedidos por hora POR IP, e este script entra com oito clientes
 * seguidos da mesma maquina — exatamente o padrao que o limite existe para barrar.
 * Zerar o contador aqui e legitimo porque o alvo do teste e outro; o que NAO se faz e
 * afrouxar o limite na API para o script passar.
 */
async function limparLimiteDeTaxa(padrao = 'taxa:*auth*'): Promise<void> {
  // ioredis mora em apps/api; o script e do repositorio e alcanca por caminho.
  const { Redis } = await import('../apps/api/node_modules/ioredis/built/index.js');
  const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
  const chaves = await redis.keys(padrao);
  if (chaves.length > 0) await redis.del(...chaves);
  await redis.quit();
}

async function entrarComoCliente(documento: string): Promise<string> {
  await limparLimiteDeTaxa();
  await chamar('/auth/otp', {
    metodo: 'POST',
    corpo: { documento, aparelho: 'verificacao-sessao-5' },
  });
  const r = await chamar<{ accessToken: string }>('/auth/verify', {
    metodo: 'POST',
    corpo: {
      documento,
      codigo: process.env.OTP_DEV_FIXED_CODE ?? '000000',
      aparelho: 'verificacao-sessao-5',
      plataforma: 'web',
      versaoApp: '0.5.0',
    },
  });
  if (!r.corpo?.accessToken) {
    throw new Error(`Login do cliente falhou (${r.status}): ${JSON.stringify(r.corpo)}`);
  }
  return r.corpo.accessToken;
}

/**
 * Entra como supervisor, passando pelo cadastro do segundo fator.
 *
 * O primeiro acesso do atendente devolve o segredo do TOTP em vez da sessao — e aqui
 * o script faz o que a pessoa faria com o autenticador no celular: guarda o segredo e
 * volta com o codigo. Nao existe login de atendente sem segundo fator, e o script nao
 * e excecao a isso.
 */
async function entrarComoAtendente(email: string): Promise<string | null> {
  const primeiro = await chamar<{
    accessToken?: string;
    precisaDeTotp?: boolean;
    segredoParaCadastro?: string | null;
  }>('/staff/login', { metodo: 'POST', corpo: { email, senha: 'demo1234' } });

  if (primeiro.corpo.accessToken) return primeiro.corpo.accessToken;
  if (!primeiro.corpo.precisaDeTotp) return null;

  const { PrismaClient } = await import('../packages/db/src');
  const db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
  const atendente = await db.staffUser.findFirst({ where: { email } });
  await db.$disconnect();
  if (!atendente?.mfaSecretEnc) return null;

  const segredo = decryptField(Buffer.from(atendente.mfaSecretEnc));
  const { generate } = await import('../apps/api/node_modules/otplib/dist/index.js');
  const codigo = await generate({ secret: segredo });

  const segundo = await chamar<{ accessToken?: string }>('/staff/login', {
    metodo: 'POST',
    corpo: { email, senha: 'demo1234', totp: codigo },
  });
  return segundo.corpo.accessToken ?? null;
}

/** `audit_log.id` e bigint e `JSON.stringify` recusa BigInt sem ajuda. */
function comoTexto(valor: unknown): string {
  return JSON.stringify(valor, (_k, v) => (typeof v === 'bigint' ? v.toString() : v));
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Este script nao roda em producao.');
  }

  const db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });

  const saude = await chamar<{ status: string }>('/health');
  if (saude.status !== 200) {
    throw new Error(`API fora do ar em ${API}. Rode: bash scripts/api-dev.sh`);
  }

  // Os contadores de limite de taxa sobrevivem entre execucoes: sem zerar, a
  // segunda rodada do script na mesma hora acusa falha onde nao ha nenhuma.
  await limparLimiteDeTaxa('taxa:*');

  // Este roteiro esgota cota, fecha sorteio e converte indicacao — tudo irreversivel
  // por definicao. Rodar em cima do estado da rodada anterior nao "quase funciona":
  // ele acusa falha onde o sistema esta certo. Melhor parar e dizer o que fazer do
  // que reabrir cota na marra para o proprio teste passar.
  const jaRodou =
    (await db.coupon.count()) > 0 || (await db.raffle.count({ where: { status: 'rascunho' } })) === 0;
  if (jaRodou) {
    throw new Error(
      'O banco ja tem cupom emitido ou sorteio conduzido.\n' +
        '  Este roteiro precisa de estado limpo. Rode:  pnpm db:seed',
    );
  }

  // ---------------------------------------------------------------- clube
  console.log('\nCLUBE DE CUPONS (§10)\n');

  const cliente = await db.customer.findFirstOrThrow({
    where: { docType: 'CPF', contracts: { some: { status: 'ativo', deletedAt: null } } },
    orderBy: { id: 'asc' },
  });
  const documento = decryptField(Buffer.from(cliente.docEnc));
  const token = await entrarComoCliente(documento);
  ok('cliente entrou no app', cliente.name);

  const ofertas = await chamar<
    { id: string; parceiro: string; titulo: string; podeResgatar: boolean; restantes: number | null }[]
  >('/club/offers', { token });
  conferir(
    'clube lista as 8 ofertas dos parceiros',
    Array.isArray(ofertas.corpo) && ofertas.corpo.length === 8,
    `${Array.isArray(ofertas.corpo) ? ofertas.corpo.length : 0} ofertas`,
  );

  const porCategoria = await chamar<unknown[]>('/club/offers?categoria=pet', { token });
  conferir(
    'filtro por categoria devolve so o pet shop',
    Array.isArray(porCategoria.corpo) && porCategoria.corpo.length === 1,
  );

  const busca = await chamar<unknown[]>('/club/offers?busca=pizza', { token });
  conferir('busca por texto encontra a pizzaria', Array.isArray(busca.corpo) && busca.corpo.length === 1);

  // A oferta da pizzaria: cota de 1 por cliente, que e a que o segundo resgate testa.
  // Escolher "a primeira resgatavel" pegaria a farmacia, que permite 2 — e o teste
  // passaria a afirmar o contrario do que quer dizer.
  const cotaUnitaria = await db.offer.findFirstOrThrow({
    where: { perCustomerQuota: 1, status: 'publicada', totalQuota: { gt: 10 } },
    orderBy: { totalQuota: 'desc' },
  });
  const alvo = ofertas.corpo.find((o) => o.id === cotaUnitaria.id && o.podeResgatar);
  if (!alvo) throw new Error('Nenhuma oferta de cota unitaria resgatavel — o seed rodou?');

  const resgate = await chamar<{ id: string; codigo: string; qr: string; parceiro: string }>(
    `/club/offers/${alvo.id}/redeem`,
    { metodo: 'POST', corpo: { aceitoRegras: true }, token },
  );
  conferir(
    'resgate devolve codigo e QR',
    resgate.status === 201 && /^UPD-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{2}$/.test(resgate.corpo?.codigo ?? ''),
    resgate.corpo?.codigo,
  );

  const noBanco = await db.coupon.findFirst({ where: { id: resgate.corpo.id } });
  conferir(
    'o banco guarda o HMAC, nunca o codigo em claro',
    noBanco !== null &&
      !JSON.stringify(noBanco).includes(resgate.corpo.codigo.replace(/-/g, '')),
  );

  // Cota por cliente: a segunda tentativa tem que bater na constraint.
  const segundo = await chamar<{ mensagem: string }>(`/club/offers/${alvo.id}/redeem`, {
    metodo: 'POST',
    corpo: { aceitoRegras: true },
    token,
  });
  conferir(
    'segundo resgate do mesmo cliente e recusado pela cota',
    segundo.status === 409,
    segundo.corpo?.mensagem,
  );

  // Cota total, com dois resgates SIMULTANEOS na oferta de cota 3.
  const curta = await db.offer.findFirstOrThrow({ where: { totalQuota: 3 } });
  const antes = await db.coupon.count({ where: { offerId: curta.id } });
  const outros = await db.customer.findMany({
    where: {
      docType: 'CPF',
      id: { not: cliente.id },
      contracts: { some: { status: 'ativo', deletedAt: null } },
    },
    orderBy: { id: 'asc' },
    take: 6,
  });
  // Os logins sao SEQUENCIAIS, e os resgates e que sao simultaneos. Seis pedidos de
  // OTP ao mesmo tempo do mesmo IP esbarram no limite de taxa — que e o limite
  // fazendo o trabalho dele. O que precisa acontecer junto e o `POST /redeem`.
  const tokens: string[] = [];
  for (const c of outros) {
    tokens.push(await entrarComoCliente(decryptField(Buffer.from(c.docEnc))));
  }
  const simultaneos = await Promise.all(
    tokens.map((t) =>
      chamar<{ mensagem?: string }>(`/club/offers/${curta.id}/redeem`, {
        metodo: 'POST',
        corpo: { aceitoRegras: true },
        token: t,
      }),
    ),
  );
  const emitidos = simultaneos.filter((r) => r.status === 201).length;
  const recusados = simultaneos.filter((r) => r.status === 409).length;
  const depois = await db.coupon.count({ where: { offerId: curta.id } });
  conferir(
    'seis resgates simultaneos numa cota de 3 nao furam a cota',
    depois - antes <= 3 && emitidos + recusados === 6,
    `${emitidos} emitidos, ${recusados} recusados, ${depois - antes} linhas novas no banco`,
  );

  // ---------------------------------------------------------- parceiro
  console.log('\nPAINEL DO PARCEIRO (§10)\n');

  const usuario = await db.partnerUser.findFirstOrThrow({
    where: { partner: { offers: { some: { id: alvo.id } } } },
    include: { partner: true },
  });
  const login = await chamar<{ accessToken: string; usuario: { parceiro: string } }>(
    '/partner/login',
    { metodo: 'POST', corpo: { email: usuario.email, senha: 'parceiro123' } },
  );
  conferir('parceiro entra no painel', login.status === 201, login.corpo?.usuario?.parceiro);
  const tokenParceiro = login.corpo.accessToken;

  const cupons = await chamar<{ codigo: string; primeiroNome: string }[]>('/partner/coupons', {
    token: tokenParceiro,
  });
  const meu = cupons.corpo.find((c) => c.codigo === resgate.corpo.codigo);
  conferir('o cupom aparece no painel do parceiro', meu !== undefined);
  conferir(
    'o parceiro ve SO o primeiro nome',
    meu?.primeiroNome === cliente.name.split(' ')[0] &&
      !JSON.stringify(cupons.corpo).includes(cliente.name),
    meu?.primeiroNome,
  );
  conferir(
    'nenhum campo de documento, telefone ou endereco na resposta',
    !/documento|cpf|cnpj|telefone|endereco|contrato/i.test(JSON.stringify(cupons.corpo)),
  );

  const baixa = await chamar<{ resgatadoEm: string | null }>('/partner/coupons/redeem', {
    metodo: 'POST',
    corpo: { codigo: resgate.corpo.codigo.toLowerCase().replace(/-/g, '') },
    token: tokenParceiro,
  });
  conferir(
    'baixa aceita o codigo digitado sem hifen e em minuscula',
    baixa.status === 201 && baixa.corpo?.resgatadoEm !== null,
  );

  const rebaixa = await chamar<{ mensagem: string }>('/partner/coupons/redeem', {
    metodo: 'POST',
    corpo: { codigo: resgate.corpo.codigo },
    token: tokenParceiro,
  });
  conferir('a segunda baixa do mesmo cupom e recusada', rebaixa.status === 409, rebaixa.corpo?.mensagem);

  const alheio = await db.coupon.findFirst({
    where: { offer: { partnerId: { not: usuario.partnerId } } },
    include: { offer: true },
  });
  if (alheio) {
    const { gerarCodigoDeCupom } = await import('../apps/api/src/clube/codigo-de-cupom');
    const codigoAlheio = gerarCodigoDeCupom(alheio.offerId, alheio.customerId, alheio.nonce);
    const tentativa = await chamar<unknown>('/partner/coupons/redeem', {
      metodo: 'POST',
      corpo: { codigo: codigoAlheio },
      token: tokenParceiro,
    });
    conferir(
      'parceiro nao da baixa em cupom de outro parceiro',
      tentativa.status === 404 || tentativa.status === 409,
    );
  }

  // RLS: o parceiro nao le customers, nem por SQL bruto no papel da aplicacao.
  const app = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL_APP });
  const lidos = await app.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`SELECT set_config('app.actor_kind','partner',true)`);
    await tx.$executeRawUnsafe(`SELECT set_config('app.customer_id','',true)`);
    await tx.$executeRawUnsafe(`SELECT set_config('app.partner_id','${usuario.partnerId}',true)`);
    const clientes = await tx.$queryRawUnsafe<{ n: bigint }[]>('SELECT count(*) AS n FROM customers');
    const contratos = await tx.$queryRawUnsafe<{ n: bigint }[]>('SELECT count(*) AS n FROM contracts');
    const meusCupons = await tx.$queryRawUnsafe<{ n: bigint }[]>('SELECT count(*) AS n FROM coupons');
    return {
      clientes: Number(clientes[0]!.n),
      contratos: Number(contratos[0]!.n),
      cupons: Number(meusCupons[0]!.n),
    };
  });
  conferir(
    'RLS: parceiro autenticado le ZERO linhas de customers',
    lidos.clientes === 0,
    `customers=${lidos.clientes}, contracts=${lidos.contratos}`,
  );
  conferir(
    'RLS: parceiro le so os cupons das proprias ofertas',
    lidos.cupons > 0 && lidos.cupons < (await db.coupon.count()),
    `${lidos.cupons} de ${await db.coupon.count()}`,
  );
  await app.$disconnect();

  // ---------------------------------------------------------- sorteio
  console.log('\nSORTEIO VERIFICAVEL (§9)\n');

  const tokenStaff = await entrarComoAtendente('supervisor@updown.net.br');
  if (!tokenStaff) {
    console.log('  ! nao consegui entrar como supervisor; conduza o sorteio pelo console.');
  } else {
    const rascunho = await db.raffle.findFirstOrThrow({ where: { status: 'rascunho' } });

    const commit = await chamar<{ commitHash: string; proximoPasso: string }>(
      `/staff/raffles/${rascunho.id}/commit`,
      { metodo: 'POST', corpo: { confirmado: true }, token: tokenStaff },
    );
    conferir(
      'passo 1: commit publica o sha256 do seed',
      commit.status === 201 && /^[0-9a-f]{64}$/.test(commit.corpo?.commitHash ?? ''),
      commit.corpo?.commitHash?.slice(0, 16),
    );

    const recommit = await chamar<unknown>(`/staff/raffles/${rascunho.id}/commit`, {
      metodo: 'POST',
      corpo: { confirmado: true },
      token: tokenStaff,
    });
    conferir('o commit nao pode ser refeito', recommit.status === 409);

    const fechamento = await chamar<{ snapshotSha256: string; participantes: number }>(
      `/staff/raffles/${rascunho.id}/close`,
      { metodo: 'POST', token: tokenStaff },
    );
    conferir(
      'passo 2: fechamento congela a lista e publica o hash',
      fechamento.status === 201 && fechamento.corpo.participantes > 0,
      `${fechamento.corpo?.participantes} bilhetes`,
    );

    const csv = await chamar<string>(`/raffles/${rascunho.id}/snapshot.csv`);
    const shaDoCsv = createHash('sha256').update(csv.corpo as string, 'utf8').digest('hex');
    conferir(
      'o sha256 do CSV baixado bate com o publicado',
      shaDoCsv === fechamento.corpo.snapshotSha256,
      shaDoCsv.slice(0, 16),
    );

    const ENTROPIA = '84213';
    const apuracao = await chamar<{ bilheteVencedor: number }>(
      `/staff/raffles/${rascunho.id}/draw`,
      { metodo: 'POST', corpo: { entropia: ENTROPIA, confirmado: true }, token: tokenStaff },
    );
    conferir(
      'passo 3: apuracao sai com um bilhete vencedor',
      apuracao.status === 201 && apuracao.corpo.bilheteVencedor > 0,
      `bilhete ${apuracao.corpo?.bilheteVencedor}`,
    );

    const antesDaRevelacao = await chamar<{ prova: unknown }>(`/raffles/${rascunho.id}/verify`);
    conferir(
      'antes da revelacao a pagina publica NAO mostra o seed',
      antesDaRevelacao.corpo.prova === null,
    );

    const revelacao = await chamar<{ seedRevelado: string }>(
      `/staff/raffles/${rascunho.id}/reveal`,
      { metodo: 'POST', token: tokenStaff },
    );
    conferir('passo 4: revelacao publica o seed', revelacao.status === 201);

    // A conta, refeita aqui fora, do zero.
    const v = await chamar<{
      prova: {
        seed: string;
        commitHash: string;
        entropia: string;
        snapshotSha256: string;
        mensagem: string;
        hmacHex: string;
        n: number;
        restoDecimal: string;
        bilheteVencedor: number;
      };
      ganhador: { bilhete: number; nome: string };
      simulado: boolean;
    }>(`/raffles/${rascunho.id}/verify`);

    const p = v.corpo.prova;
    conferir(
      'sha256(seed revelado) == commit publicado antes do periodo',
      createHash('sha256').update(p.seed, 'utf8').digest('hex') === p.commitHash,
    );
    conferir('a mensagem do HMAC e entropia|snapshot', p.mensagem === `${p.entropia}|${p.snapshotSha256}`);
    const hmacAqui = createHmac('sha256', p.seed).update(p.mensagem, 'utf8').digest('hex');
    conferir('o HMAC recalculado por fora bate', hmacAqui === p.hmacHex, hmacAqui.slice(0, 16));
    const restoAqui = BigInt(`0x${hmacAqui}`) % BigInt(p.n);
    conferir('o resto da divisao bate', restoAqui.toString(10) === p.restoDecimal);
    conferir(
      'o bilhete vencedor recalculado bate com o publicado',
      Number(restoAqui) + 1 === p.bilheteVencedor,
      `bilhete ${p.bilheteVencedor} de ${p.n}`,
    );
    conferir('a pagina publica avisa que e simulacao', v.corpo.simulado === true);
    conferir(
      'o ganhador aparece com nome parcial',
      /^\S+( [A-Z]\.)+$/.test(v.corpo.ganhador?.nome ?? ''),
      v.corpo.ganhador?.nome,
    );

    const semAuth = await fetch(`${API}/raffles/${rascunho.id}/verify`);
    conferir('a pagina de verificacao abre SEM autenticacao', semAuth.status === 200);
  }

  const anterior = await db.raffle.findFirst({
    where: { status: 'sorteado', title: 'Sorteio do mes passado' },
  });
  if (anterior) {
    const v = await chamar<{ prova: { seed: string; commitHash: string; hmacHex: string; mensagem: string; n: number; bilheteVencedor: number } }>(
      `/raffles/${anterior.id}/verify`,
    );
    const p = v.corpo.prova;
    const hmac = createHmac('sha256', p.seed).update(p.mensagem, 'utf8').digest('hex');
    conferir(
      'o sorteio anterior do seed tambem fecha a prova',
      createHash('sha256').update(p.seed, 'utf8').digest('hex') === p.commitHash &&
        hmac === p.hmacHex &&
        Number(BigInt(`0x${hmac}`) % BigInt(p.n)) + 1 === p.bilheteVencedor,
    );
  }

  // ---------------------------------------------------------- indicacao
  console.log('\nINDIQUE E GANHE (§12)\n');

  const painel = await chamar<{ codigo: string; link: string; limiteNoPeriodo: number }>(
    '/referrals',
    { token },
  );
  conferir(
    'o cliente tem codigo curto e legivel',
    /^UPD-[0-9A-Z]{4}$/.test(painel.corpo?.codigo ?? ''),
    painel.corpo?.codigo,
  );

  const auto = await chamar<{ mensagem: string }>('/referrals', {
    metodo: 'POST',
    corpo: { documento },
    token,
  });
  conferir('autoindicacao pelo documento e bloqueada', auto.status === 409, auto.corpo?.mensagem);

  const jaCliente = await chamar<{ mensagem: string }>('/referrals', {
    metodo: 'POST',
    corpo: { documento: decryptField(Buffer.from(outros[0]!.docEnc)) },
    token,
  });
  conferir('indicar quem ja e cliente e bloqueado', jaCliente.status === 409, jaCliente.corpo?.mensagem);

  const { gerarCpf, prngComSemente } = await import('../packages/db/src/documentos');
  const sortear = prngComSemente(Date.now() % 100000);
  const novo = gerarCpf(sortear);
  const indicada = await chamar<{ id: string; status: string }>('/referrals', {
    metodo: 'POST',
    corpo: { documento: novo, endereco: 'Rua Muito Distante, 9999 - Outro Bairro' },
    token,
  });
  conferir('indicacao legitima e aceita', indicada.status === 201, indicada.corpo?.status);

  const naoPersistido = await db.referral.findFirst({ where: { id: indicada.corpo?.id } });
  conferir(
    'o documento do indicado NAO esta no banco — so o hash',
    naoPersistido !== null && !JSON.stringify(naoPersistido).includes(novo.replace(/\D/g, '')),
  );

  const repetida = await chamar<unknown>('/referrals', {
    metodo: 'POST',
    corpo: { documento: novo },
    token,
  });
  conferir('a mesma pessoa nao pode ser indicada duas vezes', repetida.status === 409);

  // Converter indicacao e ato comercial: quem tem a permissao e `vendas`, nao o
  // supervisor que conduz o sorteio. Os dois papeis existem separados de proposito, e
  // o teste abaixo confirma que a separacao nao e decorativa.
  const tokenVendas = await entrarComoAtendente('vendas@updown.net.br');

  if (!tokenVendas) console.log('  ! nao consegui entrar como vendas; a conversao nao foi exercitada.');

  if (tokenStaff && tokenVendas) {
    const contratoLivre = await db.contract.findFirstOrThrow({
      where: { status: 'ativo', customerId: { not: cliente.id } },
      orderBy: { id: 'desc' },
    });

    const pelaSupervisao = await chamar<unknown>('/staff/referrals/convert', {
      metodo: 'POST',
      corpo: { documento: novo, contratoId: contratoLivre.id, primeiraFaturaPaga: true },
      token: tokenStaff,
    });
    conferir(
      'supervisor NAO converte indicacao — a permissao e de vendas',
      pelaSupervisao.status === 403,
    );

    const semFatura = await chamar<{ statusRecompensa: string; situacao: string }>(
      '/staff/referrals/convert',
      {
        metodo: 'POST',
        corpo: { documento: novo, contratoId: contratoLivre.id, primeiraFaturaPaga: false },
        token: tokenVendas,
      },
    );
    conferir(
      'contrato ativo sem fatura paga NAO credita',
      semFatura.corpo?.statusRecompensa === 'pendente',
      semFatura.corpo?.situacao,
    );

    const comFatura = await chamar<{ statusRecompensa: string; recompensaCentavos: number }>(
      '/staff/referrals/convert',
      {
        metodo: 'POST',
        corpo: { documento: novo, contratoId: contratoLivre.id, primeiraFaturaPaga: true },
        token: tokenVendas,
      },
    );
    conferir(
      'com a primeira fatura paga a recompensa e creditada',
      comFatura.corpo?.statusRecompensa === 'aprovado',
      `R$ ${(comFatura.corpo?.recompensaCentavos ?? 0) / 100}`,
    );

    const credito = await db.referralReward.findFirst({ where: { referralId: indicada.corpo.id } });
    conferir('o credito virou lancamento em referral_rewards', credito !== null);
  }

  // ---------------------------------------------------------- conteudo
  console.log('\nCONTEUDO (§11)\n');

  const planos = await chamar<{ planos: { ehOMeu: boolean }[]; canalDoBotao: string }>(
    '/content/plans',
    { token },
  );
  conferir(
    'a vitrine marca o plano atual do cliente',
    planos.corpo.planos.some((p) => p.ehOMeu) && planos.corpo.canalDoBotao === 'vendas',
  );

  const videos = await chamar<{ id: string; liberado: boolean }[]>('/content/videos', { token });
  conferir(
    'os 3 videos aparecem liberados para contrato ativo',
    videos.corpo.length === 3 && videos.corpo.every((v) => v.liberado),
  );

  const acesso = await chamar<{ url: string; expiraEmSegundos: number; marcaDagua: string }>(
    `/content/videos/${videos.corpo[0]!.id}/access`,
    { metodo: 'POST', token },
  );
  conferir(
    'o acesso ao video sai com token curto e marca dagua',
    acesso.status === 201 && acesso.corpo.expiraEmSegundos <= 900 && acesso.corpo.marcaDagua.length > 0,
    `${acesso.corpo?.expiraEmSegundos}s`,
  );
  conferir(
    'nenhum id de cliente solto na URL do video',
    !acesso.corpo.url.includes(cliente.id),
  );

  // Contrato cancelado: o mesmo video tem que ser recusado.
  const cancelado = await db.customer.findFirst({
    where: { docType: 'CPF', contracts: { every: { status: 'cancelado' } } },
    orderBy: { id: 'asc' },
  });
  if (cancelado) {
    const tk = await entrarComoCliente(decryptField(Buffer.from(cancelado.docEnc)));
    const recusa = await chamar<unknown>(`/content/videos/${videos.corpo[0]!.id}/access`, {
      metodo: 'POST',
      token: tk,
    });
    conferir('contrato cancelado nao abre video', recusa.status === 403);
  } else {
    // A base nao tem ninguem so com contrato cancelado; cancelamos um de propriedade
    // do proprio script e desfazemos em seguida.
    const vitima = await db.contract.findFirstOrThrow({
      where: { status: 'ativo', customerId: { not: cliente.id } },
      include: { customer: true },
      orderBy: { id: 'desc' },
    });
    await db.contract.update({ where: { id: vitima.id }, data: { status: 'cancelado' } });
    const tk = await entrarComoCliente(decryptField(Buffer.from(vitima.customer.docEnc)));
    const recusa = await chamar<{ mensagem: string }>(
      `/content/videos/${videos.corpo[0]!.id}/access`,
      { metodo: 'POST', token: tk },
    );
    conferir('contrato cancelado nao abre video', recusa.status === 403, recusa.corpo?.mensagem);
    await db.contract.update({ where: { id: vitima.id }, data: { status: 'ativo' } });
  }

  const manual = await chamar<{ slug: string }[]>('/content/manual', { token });
  conferir('o manual tem artigos publicados', manual.corpo.length >= 6, `${manual.corpo.length} artigos`);

  const buscaManual = await chamar<{ slug: string }[]>('/content/manual?busca=senha do wifi', {
    token,
  });
  conferir(
    'a busca em portugues encontra o artigo da senha',
    buscaManual.corpo.some((a) => a.slug === 'trocar-senha-wifi'),
  );

  const voto = await chamar<{ meuVoto: boolean; uteis: number }>(
    '/content/manual/trocar-senha-wifi/feedback',
    { metodo: 'POST', corpo: { util: true }, token },
  );
  conferir('"isto resolveu seu problema?" registra o voto', voto.corpo?.meuVoto === true);

  const revoto = await chamar<{ meuVoto: boolean; uteis: number; naoUteis: number }>(
    '/content/manual/trocar-senha-wifi/feedback',
    { metodo: 'POST', corpo: { util: false, comentario: 'faltou o passo do 5 GHz' }, token },
  );
  conferir(
    'o segundo voto troca em vez de somar',
    revoto.corpo?.meuVoto === false && revoto.corpo.uteis === 0 && revoto.corpo.naoUteis === 1,
  );

  const links = await chamar<{ links: { abrirNoNavegadorDoSistema: boolean }[] }>('/content/links', {
    token,
  });
  conferir(
    'todo link externo abre no navegador do sistema',
    links.corpo.links.every((l) => l.abrirNoNavegadorDoSistema === true),
  );

  // ---------------------------------------------------------- auditoria
  console.log('\nAUDITORIA (invariante 1)\n');

  for (const acao of ['coupon.issue', 'coupon.redeem', 'raffle.commit', 'raffle.snapshot', 'raffle.draw', 'raffle.reveal', 'referral.create', 'referral.reward']) {
    const n = await db.auditLog.count({ where: { action: acao } });
    conferir(`${acao} registrado`, n > 0, `${n} evento(s)`);
  }

  const semCodigo = await db.auditLog.findMany({
    where: { action: { in: ['coupon.issue', 'coupon.redeem'] } },
    take: 50,
  });
  conferir(
    'o codigo do cupom NAO aparece no audit_log',
    !comoTexto(semCodigo).includes(resgate.corpo.codigo),
  );

  const semSeed = await db.auditLog.findMany({ where: { action: 'raffle.commit' }, take: 10 });
  conferir(
    'o seed do sorteio NAO aparece no evento de commit',
    !semSeed.some((e) => comoTexto(e.after).includes('seed"')),
  );

  console.log('');
  console.log(`  ${passou} passaram, ${falhou} falharam`);
  console.log('');

  await db.$disconnect();
  process.exit(falhou === 0 ? 0 : 1);
}

main().catch((erro: unknown) => {
  console.error('\n', erro instanceof Error ? erro.message : erro, '\n');
  process.exit(1);
});
