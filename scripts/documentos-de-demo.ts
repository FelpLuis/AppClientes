/**
 * Mostra alguns documentos da base de demonstracao, em claro, para poder fazer login
 * durante a demo e nos testes manuais.
 *
 *   pnpm tsx scripts/documentos-de-demo.ts
 *   pnpm tsx scripts/documentos-de-demo.ts --json
 *
 * Os documentos sao SINTETICOS (gerados por algoritmo no seed), entao imprimi-los nao
 * expoe ninguem. Este script recusa rodar com NODE_ENV=production, onde os documentos
 * sao de gente de verdade.
 */
import 'dotenv/config';
import { PrismaClient } from '../packages/db/src';
import { decryptField, mascararDoc } from '../packages/db/src/crypto';

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Este script nao roda em producao: ele imprime documento em claro.');
  }

  const db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });

  const [pessoas, empresas, inadimplente] = await Promise.all([
    db.customer.findMany({ where: { docType: 'CPF' }, orderBy: { id: 'asc' }, take: 3 }),
    db.customer.findMany({ where: { docType: 'CNPJ' }, orderBy: { id: 'asc' }, take: 2 }),
    db.contract.findFirst({
      where: { isDelinquent: true },
      orderBy: { id: 'asc' },
      include: { customer: true },
    }),
  ]);

  const linha = (c: { name: string; docEnc: Uint8Array; docType: string }, nota = '') => ({
    nome: c.name,
    tipo: c.docType,
    documento: decryptField(Buffer.from(c.docEnc)),
    mascarado: mascararDoc(decryptField(Buffer.from(c.docEnc))),
    nota,
  });

  const saida = [
    ...pessoas.map((c) => linha(c)),
    ...empresas.map((c) => linha(c, 'CNPJ — prioridade 1 em vendas e suporte')),
    ...(inadimplente ? [linha(inadimplente.customer, 'contrato inadimplente')] : []),
  ];

  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(saida, null, 2));
  } else {
    console.log('');
    console.log('  Documentos da base de demonstracao (sinteticos):');
    console.log('');
    for (const s of saida) {
      console.log(`  ${s.documento.padEnd(16)} ${s.tipo.padEnd(5)} ${s.nome}`);
      if (s.nota) console.log(`  ${''.padEnd(16)} ${''.padEnd(5)} ${s.nota}`);
    }
    console.log('');
    console.log('  Senha da Central do Assinante (todos, na demonstracao): central123');
    console.log(`  Codigo do OTP em desenvolvimento: ${process.env.OTP_DEV_FIXED_CODE ?? '000000'}`);
    console.log('');
  }

  await db.$disconnect();
}

main().catch((erro: unknown) => {
  console.error(erro instanceof Error ? erro.message : erro);
  process.exit(1);
});
