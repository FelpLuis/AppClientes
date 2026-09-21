/**
 * Dados de demonstracao do engajamento (sessao 5): clube de cupons, sorteio,
 * indicacao e conteudo.
 *
 * Separado de `seed.ts` porque sao dois assuntos com ritmos diferentes: o nucleo
 * (clientes, contratos, atendentes) quase nao muda; parceiro, oferta e artigo do
 * manual sao texto de campanha e mudam a cada conversa com o Comercial.
 *
 * Roda como DONO do banco, pelo mesmo motivo do seed principal.
 */
import { createHash } from 'node:crypto';
import * as argon2 from 'argon2';
import { encryptField, hmacComPepper, paraBytes } from './crypto';
import { gerarCnpj, prngComSemente } from './documentos';
import type { PrismaClient } from '@prisma/client';

const SEMENTE = 20260921;

/**
 * Oito parceiros de categorias diferentes (§10).
 *
 * Categorias diferentes de proposito: um clube com tres pizzarias parece um clube
 * vazio. O que faz o assinante abrir a aba e achar que tem algo para ele e a
 * variedade, nao a quantidade.
 */
const PARCEIROS = [
  {
    nome: 'Pizzaria Dom Vito',
    categoria: 'alimentacao',
    site: 'https://domvito.exemplo.com.br',
    oferta: {
      titulo: 'Pizza grande com 25% de desconto',
      tipo: 'percentual' as const,
      valor: 25,
      cotaTotal: 120,
      porCliente: 1,
      regras:
        'Valido para pizzas grandes, de segunda a quinta, no salao ou na retirada.\n' +
        'Nao acumula com outras promocoes. Um cupom por assinante por mes.',
    },
  },
  {
    nome: 'Farmacia Vida Leve',
    categoria: 'saude',
    site: 'https://vidaleve.exemplo.com.br',
    oferta: {
      titulo: 'R$ 30 de desconto acima de R$ 150',
      tipo: 'reais' as const,
      valor: 3000,
      cotaTotal: 200,
      porCliente: 2,
      regras:
        'Valido em medicamentos de venda livre, perfumaria e dermocosmeticos.\n' +
        'Nao valido para medicamentos controlados nem para o programa Farmacia Popular.',
    },
  },
  {
    nome: 'Pet Shop Focinho Feliz',
    categoria: 'pet',
    site: 'https://focinhofeliz.exemplo.com.br',
    oferta: {
      titulo: 'Banho e tosa com 30% off',
      tipo: 'percentual' as const,
      valor: 30,
      cotaTotal: 60,
      porCliente: 1,
      regras: 'Com hora marcada. Portes pequeno e medio. Nao inclui tosa higienica de raca.',
    },
  },
  {
    nome: 'Academia Corpo & Movimento',
    categoria: 'academia',
    site: 'https://corpoemovimento.exemplo.com.br',
    oferta: {
      titulo: 'Matricula gratuita + primeiro mes com 50%',
      tipo: 'percentual' as const,
      valor: 50,
      cotaTotal: 40,
      porCliente: 1,
      regras: 'Para quem nao tem matricula ativa nos ultimos 6 meses. Plano mensal ou trimestral.',
    },
  },
  {
    nome: 'Otica Olhar Certo',
    categoria: 'otica',
    site: 'https://olharcerto.exemplo.com.br',
    oferta: {
      titulo: 'Exame de vista gratuito + 20% nas lentes',
      tipo: 'percentual' as const,
      valor: 20,
      cotaTotal: 80,
      porCliente: 1,
      regras: 'Exame com hora marcada. O desconto vale para lentes com receita da propria otica.',
    },
  },
  {
    nome: 'Barbearia Navalha de Ouro',
    categoria: 'beleza',
    site: 'https://navalhadeouro.exemplo.com.br',
    oferta: {
      titulo: 'Corte + barba pelo preco do corte',
      tipo: 'brinde' as const,
      valor: 0,
      cotaTotal: 100,
      porCliente: 1,
      regras: 'De terca a quinta, das 9h as 16h. Sujeito a disponibilidade de horario.',
    },
  },
  {
    nome: 'Casa do Construtor Sao Jose',
    categoria: 'construcao',
    site: 'https://construtorsaojose.exemplo.com.br',
    oferta: {
      titulo: '15% em material eletrico e hidraulico',
      tipo: 'percentual' as const,
      valor: 15,
      cotaTotal: null,
      porCliente: 3,
      regras:
        'Nao valido para cimento, areia e brita.\n' +
        'Sem cota total: esta e a oferta que mostra o cartao "sem limite" na tela.',
    },
  },
  {
    nome: 'Hortifruti Da Roca',
    categoria: 'hortifruti',
    site: 'https://darocca.exemplo.com.br',
    oferta: {
      titulo: 'R$ 15 de desconto acima de R$ 80',
      // Cota curta de proposito: e a oferta que esgota na demonstracao e prova que a
      // cota total esta sendo aplicada pelo banco, nao pela tela.
      tipo: 'reais' as const,
      valor: 1500,
      cotaTotal: 3,
      porCliente: 1,
      regras: 'Valido de segunda a sabado. Nao valido para bebidas alcoolicas.',
    },
  },
];

const VIDEOS = [
  {
    titulo: 'Como reiniciar seu aparelho sem perder as configuracoes',
    descricao: 'Em 90 segundos: o que o reinicio resolve, o que nao resolve e quando fazer.',
    categoria: 'suporte',
    duracao: 94,
    ordem: 1,
  },
  {
    titulo: 'Wi-Fi mais rapido: onde colocar o roteador',
    descricao: 'Tres lugares que derrubam o sinal e um que resolve na maioria das casas.',
    categoria: 'suporte',
    duracao: 142,
    ordem: 2,
  },
  {
    titulo: 'Entendendo sua fatura linha a linha',
    descricao: 'O que e mensalidade, o que e proporcional e por que o primeiro mes vem diferente.',
    categoria: 'fatura',
    duracao: 168,
    ordem: 1,
  },
];

const MANUAL = [
  {
    slug: 'primeira-instalacao',
    titulo: 'O que esperar no dia da instalacao',
    resumo: 'Quem vai, quanto demora, o que voce precisa ter em maos e o que fica pronto no fim.',
    categoria: 'instalacao',
    ordem: 1,
    corpo: `
# O que esperar no dia da instalacao

A equipe chega na janela combinada e liga 15 minutos antes. A instalacao leva de
40 minutos a 2 horas, dependendo da metragem e de onde fica o ponto de entrada.

## O que voce precisa ter em maos

- Documento com foto do titular do contrato.
- Uma tomada livre perto de onde o roteador vai ficar.
- Decidido **onde** o roteador vai ficar (ver [Wi-Fi](/manual/wifi-melhor-sinal)).

## O que fica pronto quando a equipe sai

- Fibra puxada ate o ponto e conector testado.
- Roteador ligado, com nome de rede e senha definidos por voce.
- Velocidade medida na frente do tecnico, com o resultado anotado na ordem.

> Se a velocidade medida ficar abaixo de 80% do contratado, **nao assine a ordem de
> servico**. Peca o registro da ocorrencia ali mesmo — resolver depois custa outra visita.
`.trim(),
  },
  {
    slug: 'wifi-melhor-sinal',
    titulo: 'Melhorando o sinal do Wi-Fi em casa',
    resumo: 'Onde colocar o roteador, o que atrapalha o sinal e quando o problema nao e o Wi-Fi.',
    categoria: 'wifi',
    ordem: 1,
    corpo: `
# Melhorando o sinal do Wi-Fi em casa

## Onde colocar o roteador

No **centro** da casa, a meia altura, longe do chao e longe da parede. O sinal sai em
todas as direcoes: roteador no canto da sala joga metade do alcance para a rua.

## O que atrapalha de verdade

| Atrapalha muito | Atrapalha pouco |
|---|---|
| Parede de concreto, caixa d'agua, espelho grande | Movel de madeira |
| Micro-ondas ligado (na faixa de 2,4 GHz) | Televisao |
| Roteador dentro do armario ou atras da TV | Cortina |

## Quando o problema nao e o Wi-Fi

Se **um aparelho conectado por cabo** tambem esta lento, o Wi-Fi nao e o culpado.
Nesse caso, faca o teste pelo app em **Resolver sozinho** e abra um chamado com o
resultado — isso poupa uma visita tecnica.
`.trim(),
  },
  {
    slug: 'trocar-senha-wifi',
    titulo: 'Trocando a senha do Wi-Fi pelo app',
    resumo: 'Como trocar, o que acontece com os aparelhos conectados e como escolher uma boa senha.',
    categoria: 'wifi',
    ordem: 2,
    corpo: `
# Trocando a senha do Wi-Fi pelo app

Abra **Resolver sozinho** e toque em *Trocar a senha do Wi-Fi*.

## O que acontece quando voce troca

**Todos** os aparelhos conectados caem e precisam da senha nova: celulares, TV,
camera, aspirador, campainha. Faca a troca quando houver tempo para reconectar tudo.

## Escolhendo a senha

- Pelo menos 8 caracteres — o app recusa menos que isso.
- Nada de sequencia (\`12345678\`) nem a palavra "senha".
- Uma frase curta que so faz sentido para voce funciona melhor que letra trocada por
  numero: \`pizzaquartafeira\` e melhor que \`P@ssw0rd\`.

> A UpDown **nao guarda** a sua senha do Wi-Fi. Nem no aplicativo, nem no atendimento,
> nem no registro do sistema. Se voce esquecer, o caminho e trocar por outra — nunca
> "consultar qual era".
`.trim(),
  },
  {
    slug: 'entender-a-fatura',
    titulo: 'Entendendo a fatura',
    resumo: 'Por que o primeiro mes vem diferente, o que e proporcional e quando vence.',
    categoria: 'fatura',
    ordem: 1,
    corpo: `
# Entendendo a fatura

## Por que a primeira fatura vem diferente

Ela cobre o **periodo proporcional** entre o dia da instalacao e o primeiro
fechamento, mais a mensalidade do mes seguinte. Por isso vem maior que as outras —
e por isso a segunda vem no valor cheio do plano, sem surpresa.

## Vencimento

Voce escolhe o vencimento entre os dias disponiveis. A troca vale a partir do mes
seguinte ao pedido, nunca retroativa.

## Fatura em atraso

- **Ate 5 dias:** nada acontece alem do juro do boleto.
- **Apos 15 dias:** a conexao entra em velocidade reduzida.
- **Apos 30 dias:** a conexao e bloqueada e o contrato entra em cobranca.

Se voce precisa de alguns dias, use a **liberacao de 48 h** no app antes do bloqueio.
`.trim(),
  },
  {
    slug: 'liberacao-48h',
    titulo: 'Liberacao de 48 horas: como funciona',
    resumo: 'Quem pode pedir, quantas vezes por ano e o que acontece quando vence.',
    categoria: 'conta',
    ordem: 1,
    corpo: `
# Liberacao de 48 horas

Se a sua fatura venceu e a conexao esta bloqueada, voce pode liberar o sinal por
**48 horas** direto no app, sem falar com ninguem.

## Regras

- Ate **3 liberacoes por ano**, por contrato.
- **30 dias** de carencia entre uma e outra.
- A liberacao **nao cancela** a divida: ela da tempo para voce pagar.

## O que acontece quando as 48 h acabam

Se a fatura foi paga, nada — a conexao segue normal. Se nao foi, a conexao volta a
ficar bloqueada e voce fica sem direito a nova liberacao ate quitar.

> O app mostra quantas liberacoes voce ainda tem **antes** de voce pedir. Assim voce
> decide sabendo, em vez de pedir e ouvir nao.
`.trim(),
  },
  {
    slug: 'clube-de-cupons',
    titulo: 'Como usar o Clube de Cupons',
    resumo: 'Como resgatar, onde fica o QR, quanto tempo vale e o que o parceiro ve de voce.',
    categoria: 'conta',
    ordem: 2,
    corpo: `
# Como usar o Clube de Cupons

1. Na aba **Clube**, escolha a oferta e toque em *Resgatar*.
2. O app gera um codigo unico e um QR. Ele fica em **Meus cupons**.
3. No parceiro, mostre o QR ou dite o codigo. O caixa da baixa na hora.

## Quanto tempo vale

30 dias a partir do resgate. Depois disso o cupom vence e voce pode resgatar de novo,
se a cota da oferta permitir.

## O que o parceiro ve de voce

**Seu primeiro nome e o codigo do cupom. Mais nada.** O parceiro nao tem acesso ao seu
CPF, telefone, endereco nem ao seu contrato — nem se quiser.
`.trim(),
  },
];

export interface ResumoDoEngajamento {
  parceiros: number;
  ofertas: number;
  videos: number;
  artigos: number;
  /** O sorteio em rascunho, que a demonstracao vai conduzir passo a passo. */
  sorteioId: string;
  /** O sorteio ja concluido, que da conteudo a secao "ganhadores anteriores". */
  sorteioAnteriorId: string;
}

export async function semearEngajamento(db: PrismaClient): Promise<ResumoDoEngajamento> {
  const sortear = prngComSemente(SEMENTE);
  const agora = new Date();

  // Senha de demonstracao do painel do parceiro. Mesmo Argon2id do atendente —
  // parceiro tem menos alcance, nao senha mais fraca.
  const senha = await argon2.hash('parceiro123', {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });

  let ofertas = 0;
  for (const p of PARCEIROS) {
    const cnpj = gerarCnpj(sortear);
    const parceiro = await db.partner.create({
      data: {
        name: p.nome,
        cnpjHash: paraBytes(hmacComPepper(cnpj, 'parceiro')),
        cnpjEnc: paraBytes(encryptField(cnpj)),
        siteUrl: p.site,
        category: p.categoria,
        status: 'ativo',
        contractSignedAt: new Date(agora.getTime() - 40 * 86400000),
      },
    });

    // Um usuario por parceiro. E-mail deterministico para a demonstracao ter como
    // entrar sem consultar o banco: parceiro1@updown.net.br ... parceiro8@.
    await db.partnerUser.create({
      data: {
        partnerId: parceiro.id,
        email: `${chaveDoParceiro(p.nome)}@parceiro.updown.net.br`,
        name: `Balcao ${p.nome.split(' ')[0]}`,
        passwordHash: senha,
      },
    });

    await db.offer.create({
      data: {
        partnerId: parceiro.id,
        title: p.oferta.titulo,
        rulesMd: p.oferta.regras,
        discountType: p.oferta.tipo,
        discountValue: p.oferta.valor,
        totalQuota: p.oferta.cotaTotal,
        perCustomerQuota: p.oferta.porCliente,
        startsAt: new Date(agora.getTime() - 7 * 86400000),
        endsAt: new Date(agora.getTime() + 60 * 86400000),
        status: 'publicada',
      },
    });
    ofertas += 1;
  }

  // ------------------------------------------------------------------ sorteio
  //
  // DOIS sorteios futuros, e a diferenca entre eles importa para a demonstracao:
  //
  //  1. **o da campanha corrente nasce COMPROMETIDO**, com a semente ja gerada, o
  //     commit publicado e os bilhetes numerados. E ele que o app mostra — e o §9.4
  //     exige que o commit esteja publicado ANTES do periodo, entao um sorteio que o
  //     cliente ve sem commit contraria o proprio mecanismo. Restam tres passos para
  //     o console: fechar, apurar e revelar;
  //
  //  2. **o da proxima campanha nasce em RASCUNHO**, para o passo "comprometer" ter
  //     onde ser demonstrado. Um provedor de verdade tem a proxima campanha engatilhada.
  const semente = gerarSemente('campanha-corrente');
  const commitCorrente = createHash('sha256').update(semente, 'utf8').digest('hex');

  const sorteio = await db.raffle.create({
    data: {
      title: `Sorteio de ${new Intl.DateTimeFormat('pt-BR', { month: 'long' }).format(agora)}`,
      rulesMd: REGULAMENTO,
      prizeDescription: '1 ano de internet gratis (12 mensalidades do seu plano)',
      eligibilityRef: 'contrato ativo + adimplente + app visto nos ultimos 30 dias',
      drawAt: new Date(agora.getTime() + 12 * 86400000),
      opensAt: new Date(agora.getTime() - 3 * 86400000),
      status: 'comprometido',
      seedEnc: paraBytes(encryptField(semente)),
      seedCommitHash: Buffer.from(commitCorrente, 'hex'),
      commitPublishedAt: new Date(agora.getTime() - 3 * 86400000),
      // Sem autorizacao legal protocolada (§9.3), todo sorteio e simulacao — e a
      // pagina publica diz isso em letra grande.
      simulated: true,
      authorizationNumber: null,
    },
  });

  // Bilhetes da campanha corrente. A numeracao definitiva sai do FECHAMENTO, que
  // congela a lista e publica o hash dela; estes existem para o cliente ver quantos
  // tem hoje — e por que — antes de o sorteio fechar.
  await numerarBilhetes(db, sorteio.id);

  await db.raffle.create({
    data: {
      title: 'Sorteio do mes que vem',
      rulesMd: REGULAMENTO,
      prizeDescription: 'Uma bicicleta eletrica',
      eligibilityRef: 'contrato ativo + adimplente + app visto nos ultimos 30 dias',
      drawAt: new Date(agora.getTime() + 42 * 86400000),
      opensAt: new Date(agora.getTime() + 12 * 86400000),
      status: 'rascunho',
      simulated: true,
      authorizationNumber: null,
    },
  });

  // Um sorteio ANTERIOR, ja apurado e revelado, para a tela ter "ganhadores dos meses
  // passados" com link de verificacao que abre de verdade. Sem ele, a secao mais
  // convincente da tela do sorteio nasceria vazia na demonstracao.
  const anterior = await semearSorteioAnterior(db, agora);

  // ------------------------------------------------------------------ conteudo
  for (const v of VIDEOS) {
    await db.video.create({
      data: {
        title: v.titulo,
        description: v.descricao,
        // Chave do HLS no MinIO. O arquivo nao existe ate alguem subir: a tela mostra
        // o catalogo e o acesso, e o player avisa que esta sendo preparado. Fingir um
        // video que toca seria mock sem selo.
        hlsKey: `videos/${chaveDoParceiro(v.titulo)}/master.m3u8`,
        durationS: v.duracao,
        category: v.categoria,
        ordem: v.ordem,
        requiredStatus: 'ativo',
        publishedAt: new Date(agora.getTime() - 20 * 86400000),
      },
    });
  }

  for (const a of MANUAL) {
    await db.manualArticle.create({
      data: {
        slug: a.slug,
        title: a.titulo,
        summary: a.resumo,
        bodyMd: a.corpo,
        category: a.categoria,
        ordem: a.ordem,
        publishedAt: new Date(agora.getTime() - 30 * 86400000),
      },
    });
  }

  // Endereco em hash nos contratos, para o antifraude da indicacao conseguir
  // comparar "mesma casa" sem decifrar address_enc de duas tabelas.
  await preencherHashDeEndereco(db);

  return {
    parceiros: PARCEIROS.length,
    ofertas,
    videos: VIDEOS.length,
    artigos: MANUAL.length,
    sorteioId: sorteio.id,
    sorteioAnteriorId: anterior,
  };
}

/**
 * Preenche `contracts.address_hash` a partir do endereco ja cifrado.
 *
 * Roda em lote no fim do seed, e nao no laco que cria contrato, porque a
 * normalizacao do endereco mora na API (`codigo-de-indicacao.ts`) — aqui replicamos
 * a mesma normalizacao. TODO: quando houver um pacote de dominio compartilhado, as
 * duas viram uma so.
 */
async function preencherHashDeEndereco(db: PrismaClient): Promise<void> {
  const contratos = await db.contract.findMany({
    where: { addressEnc: { not: null } },
    select: { id: true, addressEnc: true },
  });

  for (const c of contratos) {
    const { decryptField } = await import('./crypto');
    const endereco = decryptField(Buffer.from(c.addressEnc!));
    const normalizado = endereco
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/\b(rua|r|avenida|av|travessa|tv|alameda|al|rodovia|br)\b\.?/g, '')
      .replace(/\b(apto|ap|apartamento|casa|cs|bloco|bl|n|no|numero)\b\.?/g, '')
      .replace(/[^a-z0-9]/g, '');
    await db.contract.update({
      where: { id: c.id },
      data: { addressHash: paraBytes(hmacComPepper(normalizado, 'endereco')) },
    });
  }
}

/**
 * Semente deterministica para o seed.
 *
 * Em producao ela e `randomBytes(32)`. Aqui precisa ser reproduzivel: um seed que
 * muda a cada execucao faria a pagina publica de verificacao mostrar numeros
 * diferentes a cada demonstracao, e ninguem conseguiria anotar um hash e conferir
 * depois.
 */
function gerarSemente(rotulo: string): string {
  return createHash('sha256').update(`semente-de-demonstracao:${rotulo}`).digest('hex');
}

/**
 * Bilhetes de um sorteio aberto: um por contrato elegivel, mais um por indicacao
 * convertida (§9.4).
 *
 * A ordem e por `contract_id`, a mesma do fechamento — assim o numero que o cliente
 * ve hoje continua sendo o dele depois que a lista congela.
 */
async function numerarBilhetes(db: PrismaClient, sorteioId: string): Promise<number> {
  const limite = new Date(Date.now() - 30 * 86400000);
  const elegiveis = await db.contract.findMany({
    where: {
      status: 'ativo',
      isDelinquent: false,
      deletedAt: null,
      customer: { appInstalls: { some: { revokedAt: null, lastSeenAt: { gte: limite } } } },
    },
    select: { id: true, customerId: true },
    orderBy: { id: 'asc' },
  });

  const instalacoes = await db.appInstall.findMany({
    where: { customerId: { in: elegiveis.map((e) => e.customerId) }, revokedAt: null },
    select: { id: true, customerId: true },
    orderBy: { lastSeenAt: 'desc' },
  });
  const porCliente = new Map<string, string>();
  for (const i of instalacoes) if (!porCliente.has(i.customerId)) porCliente.set(i.customerId, i.id);

  let numero = 0;
  const linhas = elegiveis.map((c) => {
    numero += 1;
    return {
      raffleId: sorteioId,
      contractId: c.id,
      appInstallId: porCliente.get(c.customerId) ?? null,
      ticketNumber: BigInt(numero),
      origin: 'contrato',
    };
  });
  if (linhas.length > 0) await db.raffleEntry.createMany({ data: linhas });
  return linhas.length;
}

/**
 * Um sorteio do mes passado, completo: commit, snapshot, apuracao e revelacao.
 *
 * Feito com as MESMAS funcoes do motor de producao seria melhor, mas o motor mora na
 * API e o seed mora no pacote de banco. A conta esta repetida aqui de proposito e com
 * aviso: se ela divergir, a pagina publica de verificacao acusa — que e exatamente o
 * comportamento que se quer de uma prova.
 */
async function semearSorteioAnterior(db: PrismaClient, agora: Date): Promise<string> {
  const seed = gerarSemente('sorteio-anterior');
  const commit = createHash('sha256').update(seed, 'utf8').digest('hex');
  const sorteadoEm = new Date(agora.getTime() - 25 * 86400000);

  const sorteio = await db.raffle.create({
    data: {
      title: 'Sorteio do mes passado',
      rulesMd: REGULAMENTO,
      prizeDescription: 'Uma Smart TV 50" 4K',
      eligibilityRef: 'contrato ativo + adimplente + app visto nos ultimos 30 dias',
      drawAt: sorteadoEm,
      opensAt: new Date(agora.getTime() - 55 * 86400000),
      status: 'sorteado',
      simulated: true,
      seedCommitHash: Buffer.from(commit, 'hex'),
      commitPublishedAt: new Date(agora.getTime() - 55 * 86400000),
      seedEnc: paraBytes(encryptField(seed)),
      seedRevealedAt: sorteadoEm,
      entropyValue: '84213',
      entropyPublishedAt: sorteadoEm,
      externalEntropyRef: 'valor fixo de demonstracao',
    },
  });

  const elegiveis = await db.contract.findMany({
    where: { status: 'ativo', isDelinquent: false, deletedAt: null },
    select: { id: true },
    orderBy: { id: 'asc' },
    take: 180,
  });
  if (elegiveis.length === 0) return sorteio.id;

  const linhas = ['bilhete,contrato_id,origem'];
  elegiveis.forEach((c, i) => linhas.push(`${i + 1},${c.id},contrato`));
  const csv = `${linhas.join('\n')}\n`;
  const snapshotSha = createHash('sha256').update(csv, 'utf8').digest('hex');

  await db.raffleEntry.createMany({
    data: elegiveis.map((c, i) => ({
      raffleId: sorteio.id,
      contractId: c.id,
      ticketNumber: BigInt(i + 1),
      origin: 'contrato',
    })),
  });

  await db.raffleSnapshot.create({
    data: {
      raffleId: sorteio.id,
      entriesCount: elegiveis.length,
      snapshotSha256: Buffer.from(snapshotSha, 'hex'),
      fileKey: `sorteios/${sorteio.id}/elegiveis.csv`,
      csv,
      takenAt: new Date(sorteadoEm.getTime() - 3600000),
    },
  });

  const { createHmac } = await import('node:crypto');
  const mensagem = `84213|${snapshotSha}`;
  const hmacHex = createHmac('sha256', seed).update(mensagem, 'utf8').digest('hex');
  const resto = BigInt(`0x${hmacHex}`) % BigInt(elegiveis.length);
  const vencedor = Number(resto) + 1;

  await db.raffleResult.create({
    data: {
      raffleId: sorteio.id,
      position: 1,
      ticketNumber: BigInt(vencedor),
      contractId: elegiveis[vencedor - 1]!.id,
      seedRevealed: seed,
      proof: {
        algoritmo: 'HMAC-SHA256(seed, entropia|snapshot) mod N',
        commit_hash: commit,
        snapshot_sha256: snapshotSha,
        entropia: '84213',
        mensagem,
        hmacHex,
        n: elegiveis.length,
        restoDecimal: resto.toString(10),
        bilhete_vencedor: vencedor,
        simulado: true,
      },
      verifiedAt: sorteadoEm,
      createdAt: sorteadoEm,
    },
  });

  return sorteio.id;
}

/** "Pizzaria Dom Vito" -> "pizzaria-dom-vito". */
function chaveDoParceiro(nome: string): string {
  return nome
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
}

const REGULAMENTO = `
# Regulamento

## Quem participa

Todo contrato **ativo**, **adimplente** e com o aplicativo aberto nos ultimos 30 dias
recebe **um bilhete**. Indicacao que virou cliente da **um bilhete extra**.

## Como o sorteio e feito

1. Antes do periodo, publicamos o \`sha256\` de uma semente secreta.
2. No fechamento, publicamos a lista de participantes em CSV e o \`sha256\` dela.
3. No dia, calculamos \`HMAC-SHA256(semente, entropia|lista) mod N\`, onde a entropia
   e o resultado da Loteria Federal da data.
4. Revelamos a semente. Qualquer pessoa refaz a conta e confere o ganhador.

## Aviso

**Esta e uma simulacao.** Promocao comercial por sorteio depende de autorizacao previa
da Secretaria de Premios e Apostas do Ministerio da Fazenda. Enquanto o numero da
autorizacao nao estiver neste regulamento, nenhum premio e distribuido.
`.trim();
