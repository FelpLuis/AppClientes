/**
 * Rele a cadeia inteira do audit_log e falha se algum elo estiver quebrado.
 *
 *   pnpm tsx scripts/verificar-auditoria.ts
 *   pnpm tsx scripts/verificar-auditoria.ts --json     (para o CI)
 *
 * Roda com o papel DONO: a verificacao precisa enxergar todos os eventos, de todos
 * os clientes. Sai com codigo 1 se a cadeia quebrou — e o que transforma
 * "temos auditoria" em "conseguimos provar que a auditoria nao foi mexida".
 */
import 'dotenv/config';
import { Client } from 'pg';
import { verificarCadeiaNoBanco, type ExecutorSql } from '../packages/db/src/audit';

class ExecutorPg implements ExecutorSql {
  constructor(private readonly c: Client) {}
  async $queryRawUnsafe<T = unknown>(sql: string, ...valores: unknown[]): Promise<T> {
    const r = await this.c.query(sql, valores);
    return r.rows as T;
  }
}

async function main(): Promise<void> {
  const comoJson = process.argv.includes('--json');
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL nao definida. Copie .env.example para .env.');

  const cliente = new Client({ connectionString: url });
  await cliente.connect();
  const resultado = await verificarCadeiaNoBanco(new ExecutorPg(cliente));
  await cliente.end();

  if (comoJson) {
    console.log(
      JSON.stringify(
        { ...resultado, quebras: resultado.quebras.map((q) => ({ ...q, id: q.id.toString() })) },
        null,
        2,
      ),
    );
  } else if (resultado.integra) {
    console.log('');
    console.log(`  cadeia integra: ${resultado.total} evento(s) conferido(s)`);
    console.log(`  ultimo hash:    ${resultado.ultimoHash ?? '(cadeia vazia)'}`);
    console.log('');
    console.log('  Publique este hash fora do sistema (e-mail ao DPO + storage WORM).');
    console.log('  E ele que prova amanha que o passado de hoje nao foi reescrito.');
    console.log('');
  } else {
    console.error('');
    console.error(`  CADEIA QUEBRADA — ${resultado.quebras.length} elo(s) com problema:`);
    console.error('');
    for (const q of resultado.quebras) {
      const explicacao =
        q.motivo === 'hash'
          ? 'o conteudo do evento foi alterado depois de gravado'
          : 'ha evento removido ou inserido fora de ordem antes deste';
      console.error(`  id ${q.id}  (${q.motivo}) — ${explicacao}`);
      console.error(`     esperado   ${q.esperado}`);
      console.error(`     encontrado ${q.encontrado}`);
    }
    console.error('');
  }

  process.exit(resultado.integra ? 0 : 1);
}

main().catch((erro: unknown) => {
  console.error(erro instanceof Error ? erro.message : erro);
  process.exit(1);
});
