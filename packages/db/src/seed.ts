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
    TRUNCATE video_views, videos, raffle_results, raffle_entries, raffle_snapshots,
             raffles, coupons, offers, partners, referrals, trust_releases,
             device_actions, media_objects, messages, tickets, consents,
             app_installs, contracts, customers, staff_users, roles, plans,
             contracts_history, tickets_history, offers_history, raffles_history,
             outbox, idempotency_keys, ai_interactions
    RESTART IDENTITY CASCADE`);

  console.log('Planos...');
  const planos = await Promise.all(
    [
      { name: 'UpDown 300 Mega', speedDownMbps: 300, speedUpMbps: 150, monthlyPriceCents: 9990, ixcPlanId: 301n },
      { name: 'UpDown 500 Mega', speedDownMbps: 500, speedUpMbps: 250, monthlyPriceCents: 12990, ixcPlanId: 501n },
      { name: 'UpDown 700 Mega', speedDownMbps: 700, speedUpMbps: 350, monthlyPriceCents: 15990, ixcPlanId: 701n },
    ].map((p) => db.plan.create({ data: p })),
  );

  console.log('Papeis e atendentes...');
  const papeis = await Promise.all(
    [
      { key: 'admin', name: 'Administrador', permissions: ['*'] },
      { key: 'supervisor', name: 'Supervisor de atendimento', permissions: ['ticket.*', 'staff.read', 'audit.read', 'doc.reveal'] },
      { key: 'suporte', name: 'Atendente de suporte', permissions: ['ticket.read', 'ticket.reply', 'device.reboot', 'device.wifi'] },
      { key: 'financeiro', name: 'Atendente financeiro', permissions: ['ticket.read', 'ticket.reply', 'trust_release.grant', 'doc.reveal'] },
      { key: 'vendas', name: 'Atendente de vendas', permissions: ['ticket.read', 'ticket.reply', 'referral.read'] },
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

  console.log('Sorteio de demonstracao...');
  // Um sorteio aberto, para a home do app mostrar dado do banco em vez de numero
  // inventado na tela. Ele NAO vale: RAFFLE_LIVE=false ate a autorizacao legal sair
  // (§9.3 do plano), e a UI mostra o selo DEMO. A mecanica de verdade e da sessao 5.
  const sorteio = await db.raffle.create({
    data: {
      title: `Sorteio de ${new Intl.DateTimeFormat('pt-BR', { month: 'long' }).format(new Date())}`,
      rulesMd:
        'Concorre todo contrato ativo e adimplente com o app instalado. Um bilhete por contrato.',
      prizeDescription: '1 ano de internet gratis',
      eligibilityRef: 'contrato ativo + adimplente + app ativo',
      drawAt: new Date(Date.now() + 12 * 86400000),
      status: 'aberto',
    },
  });

  // Bilhete por CONTRATO, nao por instalacao: sem isso o cliente instala o app em
  // dez aparelhos e multiplica as chances.
  const elegiveis = await db.contract.findMany({
    where: { status: 'ativo', isDelinquent: false, deletedAt: null },
    select: { id: true, customerId: true },
  });
  let numero = 0;
  for (const contrato of elegiveis) {
    const instalacao = await db.appInstall.findFirst({
      where: { customerId: contrato.customerId, revokedAt: null },
      select: { id: true },
    });
    if (!instalacao) continue;
    numero += 1;
    await db.raffleEntry.create({
      data: {
        raffleId: sorteio.id,
        contractId: contrato.id,
        appInstallId: instalacao.id,
        ticketNumber: BigInt(numero),
      },
    });
  }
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
      },
    });
  });

  const inadimplentes = await db.contract.count({ where: { isDelinquent: true } });
  const instalacoes = await db.appInstall.count();

  console.log('');
  console.log(`  clientes       ${clientes.length} (${TOTAL_CNPJ} CNPJ)`);
  console.log(`  contratos      ${clientes.length}, ${inadimplentes} inadimplentes`);
  console.log(`  instalacoes    ${instalacoes}`);
  console.log(`  bilhetes       ${await db.raffleEntry.count()} (sorteio de demonstracao)`);
  console.log(`  atendentes     ${papeis.length} com papeis distintos (senha: demo1234)`);
  console.log(`  tempo          ${((Date.now() - inicio) / 1000).toFixed(1)}s`);
  console.log('');
  console.log('  Documentos sao sinteticos com digito verificador valido.');

  await db.$disconnect();
}

main().catch(async (erro: unknown) => {
  console.error(erro instanceof Error ? erro.message : erro);
  process.exit(1);
});
