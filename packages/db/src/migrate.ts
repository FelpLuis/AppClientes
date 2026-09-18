/**
 * Runner das migrations SQL escritas a mao.
 *
 * Aplica `migrations/manual/NNN_nome.sql` em ordem, cada arquivo dentro de uma
 * transacao, registrando nome + checksum em `_migrations`. Se um arquivo ja aplicado
 * mudar no disco, o runner para: alterar migration aplicada e como reescrever
 * historico, e o proximo ambiente ficaria diferente deste sem ninguem perceber.
 *
 *   tsx src/migrate.ts            aplica o que falta
 *   tsx src/migrate.ts --down     desfaz a ultima
 *   tsx src/migrate.ts --down 3   desfaz as 3 ultimas
 *   tsx src/migrate.ts --status   so lista
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Client } from 'pg';

const PASTA = resolve(__dirname, '..', 'migrations', 'manual');

type Migration = { nome: string; sql: string; checksum: string };

function exigirEnv(nome: string): string {
  const v = process.env[nome];
  if (!v) throw new Error(`Falta a variavel de ambiente ${nome}. Copie .env.example para .env.`);
  return v;
}

/** Troca ${VAR} pelo valor do ambiente. Mantem senha fora do arquivo versionado. */
function interpolar(sql: string, arquivo: string): string {
  return sql.replace(/\$\{([A-Z0-9_]+)\}/g, (_todo, nome: string) => {
    const valor = process.env[nome];
    if (!valor) throw new Error(`${arquivo} usa \${${nome}}, mas ${nome} nao esta no ambiente.`);
    return valor.replace(/'/g, "''");
  });
}

function carregar(sufixo: '.sql' | '.down.sql'): Migration[] {
  const arquivos = readdirSync(PASTA)
    .filter((f) => (sufixo === '.sql' ? f.endsWith('.sql') && !f.endsWith('.down.sql') : f.endsWith('.down.sql')))
    .sort();
  return arquivos.map((f) => {
    const bruto = readFileSync(join(PASTA, f), 'utf8');
    return {
      nome: f.replace('.down.sql', '.sql'),
      sql: interpolar(bruto, f),
      // Checksum do arquivo bruto: se ele mudar, detectamos, mesmo que a
      // variavel interpolada tenha outro valor neste ambiente.
      checksum: createHash('sha256').update(bruto).digest('hex'),
    };
  });
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const cliente = new Client({ connectionString: exigirEnv('DATABASE_URL') });
  await cliente.connect();

  await cliente.query(`
    CREATE TABLE IF NOT EXISTS _migrations (
      nome        text PRIMARY KEY,
      checksum    text NOT NULL,
      aplicada_em timestamptz NOT NULL DEFAULT now()
    )`);

  const { rows } = await cliente.query<{ nome: string; checksum: string }>(
    'SELECT nome, checksum FROM _migrations ORDER BY nome',
  );
  const aplicadas = new Map(rows.map((r) => [r.nome, r.checksum]));

  if (args.includes('--status')) {
    for (const m of carregar('.sql')) {
      const marca = aplicadas.has(m.nome) ? 'aplicada' : 'pendente';
      console.log(`  ${marca.padEnd(9)} ${m.nome}`);
    }
    await cliente.end();
    return;
  }

  if (args.includes('--down')) {
    const quantidade = Number(args[args.indexOf('--down') + 1] ?? 1) || 1;
    const alvos = [...aplicadas.keys()].sort().reverse().slice(0, quantidade);
    const downs = new Map(carregar('.down.sql').map((m) => [m.nome, m.sql]));
    for (const nome of alvos) {
      const sql = downs.get(nome);
      if (!sql) throw new Error(`Sem arquivo .down.sql para ${nome}. Migration nao reversivel.`);
      await cliente.query('BEGIN');
      try {
        await cliente.query(sql);
        await cliente.query('DELETE FROM _migrations WHERE nome = $1', [nome]);
        await cliente.query('COMMIT');
        console.log(`  desfeita  ${nome}`);
      } catch (erro) {
        await cliente.query('ROLLBACK');
        throw erro;
      }
    }
    await cliente.end();
    return;
  }

  let aplicou = 0;
  for (const m of carregar('.sql')) {
    const anterior = aplicadas.get(m.nome);
    if (anterior) {
      if (anterior !== m.checksum) {
        throw new Error(
          `${m.nome} foi alterada depois de aplicada. Crie uma migration nova em vez de editar esta.`,
        );
      }
      continue;
    }
    await cliente.query('BEGIN');
    try {
      await cliente.query(m.sql);
      await cliente.query('INSERT INTO _migrations (nome, checksum) VALUES ($1, $2)', [
        m.nome,
        m.checksum,
      ]);
      await cliente.query('COMMIT');
      console.log(`  aplicada  ${m.nome}`);
      aplicou += 1;
    } catch (erro) {
      await cliente.query('ROLLBACK');
      console.error(`  FALHOU    ${m.nome}`);
      throw erro;
    }
  }
  console.log(aplicou === 0 ? '  nada a aplicar' : `  ${aplicou} migration(s) aplicada(s)`);
  await cliente.end();
}

main().catch((erro: unknown) => {
  console.error(erro instanceof Error ? erro.message : erro);
  process.exit(1);
});
