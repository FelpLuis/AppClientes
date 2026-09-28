/**
 * Dados de demonstracao, deterministicos (semente fixa).
 *
 * Roda como DONO do banco: precisa escrever em todo cliente, e o papel da aplicacao
 * so enxerga o proprio. Recusa rodar com NODE_ENV=production — este script apaga
 * tabela.
 */
import { createHash, randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { encryptField, hashDoc, paraBytes } from './crypto';
import { gerarCnpj, gerarCpf, prngComSemente } from './documentos';
import { prismaDono } from './client';
import { appendAudit } from './audit';
import { semearEngajamento } from './seed-engajamento';

const SEMENTE = 20260918;
const TOTAL_CPF = 270;
const TOTAL_CNPJ = 30;
const FATIA_INADIMPLENTE = 0.15;
const FATIA_COM_APP = 0.8;

const NOMES = ['Ana','Bruno','Carla','Diego','Elisa','Fabio','Gabriela','Henrique','Isabela','Joao','Karina','Lucas','Mariana','Nelson','Olivia','Paulo','Queiroz','Rafaela','Sergio','Tatiane','Ubirajara','Vanessa','Wagner','Ximena','Yuri','Zilda'];
const SOBRENOMES = ['Silva','Santos','Oliveira','Souza','Rodrigues','Ferreira','Alves','Pereira','Lima','Gomes','Costa','Ribeiro','Martins','Carvalho','Almeida','Lopes','Soares','Fernandes','Vieira','Barbosa'];
const RAZOES = ['Padaria','Mercado','Farmacia','Oficina','Clinica','Escritorio','Transportadora','Grafica','Restaurante','Academia'];
const BAIRROS = ['Centro','Jardim America','Vila Nova','Sao Jose','Boa Vista','Industrial','Alto da Serra','Parque das Flores'];

function escolher<T>(lista: readonly T[], sortear: () => number): T {
  return lista[Math.floor(sortear() * lista.length)]!;
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Seed nao roda em producao: este script apaga tabela.');
  }
  const db = prismaDono();
  const sortear = prngComSemente(SEMENTE);
  const inicio = Date.now();

  console.log('Limpando dados de demonstracao...');
  // Ordem importa: filho antes do pai. audit_log e append-only e nao entra aqui —
  // a cadeia de hash tem que sobreviver ao reseed, senao a verificacao perde sentido.
  await db.$executeRawUnsafe(`
    TRUNCATE manual_feedback, manual_articles, video_views, videos,
             raffle_results, raffle_entries, raffle_snapshots, raffles,
             coupons, offers, partner_users, partners,
             referral_rewards, referrals, trust_releases,
             device_actions, media_objects, messages, tickets, consents,
             app_installs, contracts, customers, staff_users, roles, plans,
             contracts_history, tickets_history, offers_history, raffles_history,
             outbox, idempotency_keys, ai_interactions
    RESTART IDENTITY CASCADE`);

  console.log('Planos...');
  const planos = await Promise.all(
    [
      // Os mesmos de https://www.updowntelecom.com.br/planos em 28/09/2026. Dali para a
      // frente quem muda é o Comercial, no console (Planos).
      // TODO(negócio): o site não informa a subida; metade da descida até confirmarem.
      { name: 'Plano Plus', speedDownMbps: 600, speedUpMbps: 300, monthlyPriceCents: 9990, ordem: 1, ixcPlanId: 601n },
      { name: 'Plano Prime', speedDownMbps: 850, speedUpMbps: 425, monthlyPriceCents: 11990, ordem: 2, ixcPlanId: 851n },
      { name: 'Plano Turbo', speedDownMbps: 1000, speedUpMbps: 500, monthlyPriceCents: 13990, ordem: 3, ixcPlanId: 1001n },
      {
        name: 'Wi-Fi Casa Toda',
        subtitle: 'Wi-Fi na casa toda com 3 roteadores',
        speedDownMbps: 1000,
        speedUpMbps: 500,
        monthlyPriceCents: 15990,
        ordem: 4,
        ixcPlanId: 1002n,
      },
    ].map((p) =>
      db.plan.create({
        data: {
          ...p,
          highlights: [
            'Wi-Fi 6 de alta performance',
            '100% fibra óptica',
            'Instalação rápida',
            'Suporte especializado todos os dias',
          ],
        },
      }),
    ),
  );

  console.log('Papeis e atendentes...');
  const papeis = await Promise.all(
    [
      // `channels` e o departamento: com quem o papel fala. `{*}` atende a todos.
      // TODO(negocio): a divisao abaixo e sugestao e precisa do aval da Operacao —
      // cancelamento (retencao) e sac (voz da diretoria) ficaram com o supervisor.
      { key: 'admin', name: 'Administrador', permissions: ['*'], channels: ['*'] },
      // O sorteio fica com o supervisor, nao com o suporte: comprometer, fechar,
      // apurar e revelar sao passos irreversiveis com peso juridico (§9.3).
      { key: 'supervisor', name: 'Supervisor de atendimento', permissions: ['ticket.*', 'staff.read', 'audit.read', 'doc.reveal', 'raffle.*'], channels: ['*'] },
      { key: 'suporte', name: 'Atendente de suporte', permissions: ['ticket.read', 'ticket.reply', 'device.reboot', 'device.wifi'], channels: ['suporte'] },
      { key: 'financeiro', name: 'Atendente financeiro', permissions: ['ticket.read', 'ticket.reply', 'trust_release.grant', 'doc.reveal'], channels: ['financeiro'] },
      { key: 'vendas', name: 'Atendente de vendas', permissions: ['ticket.read', 'ticket.reply', 'referral.read', 'referral.convert'], channels: ['vendas', 'indicacoes'] },
    ].map((r) => db.role.create({ data: r })),
  );

  // Argon2id de verdade, calculado agora — o valor fixo que estava aqui era um texto
  // com cara de hash e nao passava na verificacao. Senha de demonstracao: "demo1234".
  //
  // TODO(seguranca): antes de qualquer ambiente compartilhado, trocar por senha
  // individual e forcar troca no primeiro acesso.
  const SENHA_DEMO = await argon2.hash('demo1234', {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });

  // Senha da Central do Assinante dos 300 clientes de demonstracao: "central123".
  // Hash calculado UMA vez e reaproveitado — Argon2id custa ~50 ms de proposito, e
  // 300 deles fariam o seed levar meio minuto sem nenhum ganho para a demonstracao.
  // Em producao cada assinante tem a sua, vinda da sincronizacao com o IXC.
  const SENHA_DA_CENTRAL = await argon2.hash('central123', {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
  await Promise.all(
    papeis.map((papel, i) =>
      db.staffUser.create({
        data: {
          roleId: papel.id,
          email: `${papel.key}@updown.net.br`,
          name: `${escolher(NOMES, sortear)} ${escolher(SOBRENOMES, sortear)}`,
          passwordHash: SENHA_DEMO,
          mfaEnabled: i < 2,
        },
      }),
    ),
  );

  // Conta curta para a demonstracao: usuario `admin`, senha `admin`. O campo continua
  // sendo `email` na tabela, mas o login aceita identificador sem arroba — quem
  // apresenta digita isto no telao sem soletrar dominio.
  //
  // TODO(seguranca): esta conta existe SO enquanto a aprovacao do negocio nao sai.
  // Antes de qualquer ambiente compartilhado ela e apagada junto com STAFF_MFA=false.
  await db.staffUser.create({
    data: {
      roleId: papeis.find((p) => p.key === 'admin')!.id,
      email: 'admin',
      name: 'Administrador da demonstracao',
      passwordHash: await argon2.hash('admin', {
        type: argon2.argon2id,
        memoryCost: 19456,
        timeCost: 2,
        parallelism: 1,
      }),
    },
  });

  console.log(`Clientes (${TOTAL_CPF} CPF + ${TOTAL_CNPJ} CNPJ)...`);
  const clientes: { id: string; contratoId: string; ehEmpresa: boolean }[] = [];

  for (let i = 0; i < TOTAL_CPF + TOTAL_CNPJ; i += 1) {
    const ehEmpresa = i >= TOTAL_CPF;
    const doc = ehEmpresa ? gerarCnpj(sortear) : gerarCpf(sortear);
    const nome = ehEmpresa
      ? `${escolher(RAZOES, sortear)} ${escolher(SOBRENOMES, sortear)} LTDA`
      : `${escolher(NOMES, sortear)} ${escolher(SOBRENOMES, sortear)}`;
    const inadimplente = sortear() < FATIA_INADIMPLENTE;
    const plano = planos[Math.floor(sortear() * planos.length)]!;
    const endereco = `Rua ${escolher(SOBRENOMES, sortear)}, ${Math.floor(sortear() * 900) + 100} - ${escolher(BAIRROS, sortear)}`;

    const cliente = await db.customer.create({
      data: {
        ixcId: BigInt(100000 + i),
        docType: ehEmpresa ? 'CNPJ' : 'CPF',
        docHash: paraBytes(hashDoc(doc)),
        docEnc: paraBytes(encryptField(doc)),
        name: nome,
        emailEnc: paraBytes(encryptField(`cliente${i}@exemplo.com.br`)),
        phoneEnc: paraBytes(encryptField(`4899${String(1000000 + i).slice(-7)}`)),
        addressEnc: paraBytes(encryptField(endereco)),
        syncedAt: new Date(),
        // Credencial da Central do Assinante, como a sincronizacao com o IXC a
        // traria: login e o documento so com digitos (padrao do IXC) e a senha ja
        // chega aqui como hash. Este seed FAZ o papel do IXC na demonstracao.
        centralLogin: doc,
        centralPasswordHash: SENHA_DA_CENTRAL,
        centralSyncedAt: new Date(),
      },
    });

    const contrato = await db.contract.create({
      data: {
        customerId: cliente.id,
        ixcContractId: BigInt(900000 + i),
        planId: plano.id,
        status: inadimplente && sortear() < 0.3 ? 'bloqueado' : 'ativo',
        isDelinquent: inadimplente,
        daysOverdue: inadimplente ? Math.floor(sortear() * 75) + 5 : 0,
        addressEnc: paraBytes(encryptField(endereco)),
        activatedAt: new Date(Date.now() - Math.floor(sortear() * 900) * 86400000),
      },
    });

    if (sortear() < FATIA_COM_APP) {
      await db.appInstall.create({
        data: {
          customerId: cliente.id,
          platform: sortear() < 0.62 ? 'android' : sortear() < 0.9 ? 'ios' : 'web',
          appVersion: '1.0.0',
          // Hash de atributos do aparelho — nunca o IMEI.
          deviceHash: paraBytes(createHash('sha256').update(`aparelho-demo-${i}`).digest()),
          pushToken: `demo-push-${i}`,
        },
      });
    }

    await db.consent.create({
      data: {
        customerId: cliente.id,
        kind: 'privacidade',
        granted: true,
        textVersion: '2026-01-15',
        source: 'app',
      },
    });

    clientes.push({ id: cliente.id, contratoId: contrato.id, ehEmpresa });
  }

  console.log('Engajamento: parceiros, ofertas, sorteios, videos e manual...');
  // O sorteio da demonstracao nasce em RASCUNHO, sem commit e sem bilhete: os quatro
  // passos (comprometer, fechar, apurar, revelar) sao o que se demonstra no console, e
  // deixar tudo pronto aqui tiraria justamente a parte que prova o mecanismo. Quem
  // numera os bilhetes e o fechamento, que congela a lista e publica o hash dela.
  const engajamento = await semearEngajamento(db);


  // Um evento de auditoria para a cadeia nao nascer vazia e o verificador ter o
  // que conferir logo na sessao 1.
  const requestId = randomUUID();
  await db.$transaction(async (tx) => {
    await appendAudit(tx, {
      actorKind: 'system',
      action: 'seed.executado',
      entity: 'database',
      requestId,
      after: {
        semente: SEMENTE,
        clientes: clientes.length,
        cnpj: clientes.filter((c) => c.ehEmpresa).length,
        planos: planos.length,
        parceiros: engajamento.parceiros,
        sorteio_em_rascunho: engajamento.sorteioId,
        sorteio_concluido: engajamento.sorteioAnteriorId,
      },
    });
  });

  const inadimplentes = await db.contract.count({ where: { isDelinquent: true } });
  const instalacoes = await db.appInstall.count();

  console.log('');
  console.log(`  clientes       ${clientes.length} (${TOTAL_CNPJ} CNPJ)`);
  console.log(`  contratos      ${clientes.length}, ${inadimplentes} inadimplentes`);
  console.log(`  instalacoes    ${instalacoes}`);
  console.log(`  parceiros      ${engajamento.parceiros} com ${engajamento.ofertas} ofertas publicadas`);
  console.log(`  sorteios       1 comprometido (o app mostra) + 1 rascunho + 1 concluido`);
  console.log(`  bilhetes       ${await db.raffleEntry.count()} (campanha corrente + sorteio concluido)`);
  console.log(`  conteudo       ${engajamento.videos} videos e ${engajamento.artigos} artigos do manual`);
  console.log(`  atendentes     ${papeis.length} com papeis distintos (senha: demo1234)`);
  console.log(`  console        usuario "admin", senha "admin" (conta curta da demonstracao)`);
  console.log(`  app            login = CPF/CNPJ so digitos, senha da central: central123`);
  console.log(`  parceiros      senha do painel: parceiro123`);
  console.log(`  tempo          ${((Date.now() - inicio) / 1000).toFixed(1)}s`);
  console.log('');
  console.log('  Documentos sao sinteticos com digito verificador valido.');

  await db.$disconnect();
}

main().catch(async (erro: unknown) => {
  console.error(erro instanceof Error ? erro.message : erro);
  process.exit(1);
});
