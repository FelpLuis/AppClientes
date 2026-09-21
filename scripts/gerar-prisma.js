/**
 * `prisma generate` tolerante ao Windows.
 *
 * O motor do Prisma e uma DLL: enquanto a API ou um teste estiver rodando, o arquivo
 * fica aberto e a regeneracao falha com EPERM. Isso nao e motivo para o `pnpm install`
 * inteiro falhar — quem precisa do client atualizado roda `pnpm db:migrate`, que
 * gera de novo.
 */
const { spawnSync } = require('node:child_process');

const r = spawnSync('pnpm', ['--filter', '@updown/db', 'run', 'generate'], {
  stdio: 'pipe',
  shell: true,
  encoding: 'utf8',
});

if (r.status === 0) {
  console.log('  prisma client gerado');
  process.exit(0);
}

const saida = `${r.stdout ?? ''}${r.stderr ?? ''}`;
if (saida.includes('EPERM')) {
  console.warn('  aviso: nao deu para gerar o prisma client (algum processo esta com ele aberto).');
  console.warn('  Feche a API e os testes e rode: pnpm db:migrate');
  process.exit(0);
}

console.error(saida);
process.exit(1);
