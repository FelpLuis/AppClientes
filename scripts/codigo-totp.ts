/**
 * Imprime o codigo de segundo fator do atendente na demonstracao.
 *
 *   pnpm totp                              # admin@updown.net.br
 *   pnpm totp supervisor@updown.net.br
 *
 * Existe para quem apresenta nao precisar cadastrar um segredo de demonstracao no
 * autenticador do proprio celular so para abrir o console. O segredo continua
 * cifrado no banco: este script decifra em memoria e imprime so o codigo de 30 s.
 *
 * Recusa NODE_ENV=production — em ambiente de verdade o segundo fator so vale se
 * estiver no aparelho de quem entra, e nao num script que qualquer um roda.
 */
import 'dotenv/config';
import { PrismaClient } from '../packages/db/src';
import { decryptField } from '../packages/db/src/crypto';

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('codigo-totp nao roda em producao: segundo fator nao sai do aparelho.');
  }

  const email = (process.argv[2] ?? 'admin@updown.net.br').toLowerCase().trim();
  const db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
  const atendente = await db.staffUser.findFirst({ where: { email, deletedAt: null } });
  await db.$disconnect();

  if (!atendente) throw new Error(`Nao existe atendente com o e-mail ${email}.`);
  if (!atendente.mfaSecretEnc) {
    throw new Error(
      `${email} ainda nao tem segundo fator. Entre uma vez no console: a tela mostra ` +
        'o segredo para cadastrar e so entao o codigo passa a existir.',
    );
  }

  const segredo = decryptField(Buffer.from(atendente.mfaSecretEnc));
  const { generate } = await import('../apps/api/node_modules/otplib/dist/index.js');
  const codigo = await generate({ secret: segredo });

  // Quanto falta da janela de 30 s: codigo com 2 s de vida e codigo recusado.
  const restam = 30 - (Math.floor(Date.now() / 1000) % 30);
  console.log('');
  console.log(`  ${email}`);
  console.log(`  codigo: ${codigo}   (vale por mais ${restam} s)`);
  console.log('');
}

main().catch((erro: unknown) => {
  console.error('');
  console.error(erro instanceof Error ? erro.message : erro);
  console.error('');
  process.exit(1);
});
