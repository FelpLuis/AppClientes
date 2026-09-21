/**
 * Responde a um chamado como se fosse o atendente, para a demonstração.
 *
 *   pnpm tsx scripts/responder-como-atendente.ts 20260921-000001 "Ja estou vendo aqui."
 *
 * Existe porque o console do atendente é da sessão 4: até lá, este script é o outro
 * lado da conversa. Ele grava a mensagem no banco pela MESMA transação que a API usa
 * (com auditoria) e publica o evento — então o app recebe pelo WebSocket exatamente
 * como receberia de um atendente de verdade.
 */
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';
import { PrismaClient, appendAudit } from '../packages/db/src';

const CANAL_EVENTOS = 'updown:eventos';

async function main(): Promise<void> {
  const [protocolo, texto] = process.argv.slice(2);
  if (!protocolo || !texto) {
    throw new Error('Uso: tsx scripts/responder-como-atendente.ts <protocolo> "<texto>"');
  }

  const db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
  const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
  const requestId = randomUUID();

  const chamado = await db.ticket.findUnique({ where: { protocol: protocolo } });
  if (!chamado) throw new Error(`Chamado ${protocolo} nao encontrado.`);

  const atendente = await db.staffUser.findFirst({ where: { email: 'suporte@updown.net.br' } });

  const mensagem = await db.$transaction(async (tx) => {
    const criada = await tx.message.create({
      data: {
        ticketId: chamado.id,
        senderKind: 'staff',
        senderId: atendente?.id ?? null,
        kind: 'texto',
        body: texto,
      },
    });

    // Primeira resposta carimba o SLA — e só a primeira, como na API.
    if (!chamado.firstResponseAt) {
      await tx.ticket.update({
        where: { id: chamado.id },
        data: { firstResponseAt: new Date(), status: 'em_atendimento' },
      });
    }

    await appendAudit(tx, {
      actorKind: 'staff',
      actorId: atendente?.id ?? null,
      action: 'message.send',
      entity: 'ticket',
      entityId: chamado.id,
      requestId,
      after: { mensagem: criada.id, tem_texto: true, midias: 0, via: 'script-de-demonstracao' },
    });

    return criada;
  });

  await redis.publish(
    CANAL_EVENTOS,
    JSON.stringify({
      para: { customerId: chamado.customerId, atendentes: true },
      evento: {
        tipo: 'mensagem.nova',
        chamadoId: chamado.id,
        mensagem: {
          id: mensagem.id,
          chamadoId: chamado.id,
          tipo: 'texto',
          remetente: 'staff',
          remetenteNome: atendente?.name ?? 'Atendimento',
          texto,
          midias: [],
          idNoApp: null,
          criadaEm: mensagem.createdAt.toISOString(),
          lidaEm: null,
        },
      },
    }),
  );

  console.log('');
  console.log(`  respondido em ${protocolo}`);
  console.log(`  "${texto}"`);
  console.log('');

  await redis.quit();
  await db.$disconnect();
}

main().catch((erro: unknown) => {
  console.error(erro instanceof Error ? erro.message : erro);
  process.exit(1);
});
