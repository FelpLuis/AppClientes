/**
 * Administração das contas do console (§6.1, §6.2).
 *
 * Contra o Postgres e o Redis do docker-compose, com os dados do seed — nada de mock
 * de banco (CLAUDE.md).
 *
 * O que estes testes protegem:
 *
 *   - a senha inicial não volta na resposta, não vai para o `audit_log` e não sai
 *     em lugar nenhum além do Argon2id da coluna;
 *   - trocar o papel ou suspender o acesso **derruba a sessão que já estava
 *     aberta**. Sem isso, "suspender" seria um rótulo: o token do console dura 8 h
 *     e carrega as permissões dentro dele;
 *   - ninguém deixa o console sem administrador, nem por descuido (suspender o
 *     último) nem por atalho (mexer no próprio papel);
 *   - quem não tem `staff.read` não vê a lista de quem tem acesso.
 *
 * As contas que o teste cria são de uso próprio, com e-mail sorteado: a base de
 * demonstração não é alterada. O único teste que mexe em conta do seed (o do último
 * administrador) restaura tudo num `finally`.
 */
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@updown/db';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { limparLimites, subirApi } from './ajuda';

const SENHA_NOVA = 'senha-de-teste-123';

let app: INestApplication;
let db: PrismaClient;
let tokenDoAdmin: string;

/** Contas criadas pelos testes, para a limpeza no fim. */
const criadas: string[] = [];

const emailDeTeste = () => `teste-${randomUUID().slice(0, 8)}@updown.net.br`;

async function entrar(email: string, senha: string, esperado = 201): Promise<string> {
  await limparLimites(process.env.REDIS_URL!);
  const r = await request(app.getHttpServer())
    .post('/staff/login')
    .send({ email, senha })
    .expect(esperado);
  return r.body.accessToken as string;
}

async function criarConta(papel = 'suporte'): Promise<{ id: string; email: string }> {
  const email = emailDeTeste();
  const r = await request(app.getHttpServer())
    .post('/staff/users')
    .set('authorization', `Bearer ${tokenDoAdmin}`)
    .send({ nome: 'Conta de teste', email, papel, senha: SENHA_NOVA })
    .expect(201);
  criadas.push(r.body.id);
  return { id: r.body.id, email };
}

beforeAll(async () => {
  db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
  await limparLimites(process.env.REDIS_URL!);
  app = await subirApi();
  tokenDoAdmin = await entrar('admin', 'admin');
}, 60_000);

afterAll(async () => {
  // As CONTAS que o teste criou saem da base da demonstração — remoção física, e só
  // aqui: o serviço nunca apaga, porque a conta responde por chamados e por elos de
  // auditoria.
  //
  // Os EVENTOS ficam. A migration 007 tranca `audit_log` contra UPDATE e DELETE, e
  // tentar limpar aqui seria pedir para o teste furar a própria invariante que ele
  // existe para proteger. O resultado é `entity_id` apontando para conta que não
  // existe mais — e isso é o desenho: a cadeia registra o que aconteceu, não o que
  // ainda está no banco.
  if (criadas.length > 0) {
    await db.staffUser.deleteMany({ where: { id: { in: criadas } } });
  }
  await app?.close();
  await db?.$disconnect();
});

describe('lista de contas', () => {
  it('traz papel, permissões e situação — e nenhum segredo', async () => {
    const r = await request(app.getHttpServer())
      .get('/staff/users')
      .set('authorization', `Bearer ${tokenDoAdmin}`)
      .expect(200);

    const admin = (r.body as Array<Record<string, unknown>>).find((c) => c.email === 'admin');
    expect(admin).toBeDefined();
    expect(admin!.papel).toBe('admin');
    expect(admin!.souEu).toBe(true);

    // Nem o hash da senha, nem o segredo do TOTP, em campo nenhum da resposta.
    const texto = JSON.stringify(r.body);
    expect(texto).not.toContain('argon2');
    expect(texto).not.toContain('passwordHash');
    expect(texto).not.toContain('mfaSecret');
  });

  it('atendente sem `staff.read` não vê quem tem acesso ao console', async () => {
    // `suporte` tem ticket.read, ticket.reply, device.* — e nada de staff.
    const token = await entrar('suporte@updown.net.br', 'demo1234');

    await request(app.getHttpServer())
      .get('/staff/users')
      .set('authorization', `Bearer ${token}`)
      .expect(403);
  });
});

describe('criação de conta', () => {
  it('cria, deixa entrar com a senha, e a senha não aparece em lugar nenhum', async () => {
    const { id, email } = await criarConta();

    const criada = await request(app.getHttpServer())
      .get('/staff/users')
      .set('authorization', `Bearer ${tokenDoAdmin}`)
      .expect(200)
      .then((r) => (r.body as Array<Record<string, unknown>>).find((c) => c.id === id));

    expect(criada).toBeDefined();
    expect(criada!.papel).toBe('suporte');
    expect(criada!.ultimoAcesso).toBeNull();
    expect(criada!.mfaCadastrado).toBe(false);

    // A conta nova entra de verdade: o hash gravado confere com a senha digitada.
    expect(await entrar(email, SENHA_NOVA)).toBeTruthy();

    const evento = await db.auditLog.findFirst({
      where: { action: 'staff.user_created', entityId: id },
    });
    expect(evento).toBeDefined();
    // O `after` diz quem ganhou acesso e com qual papel — e nada da senha, nem em
    // claro nem em hash. Hash no log é material de ataque offline para quem ler a cadeia.
    expect(JSON.stringify(evento!.after)).not.toContain(SENHA_NOVA);
    expect(JSON.stringify(evento!.after)).not.toContain('argon2');
    expect((evento!.after as { papel?: string }).papel).toBe('suporte');

    const noBanco = await db.staffUser.findUniqueOrThrow({ where: { id } });
    expect(noBanco.passwordHash).toMatch(/^\$argon2id\$/);
  });

  it('recusa e-mail repetido com texto em português', async () => {
    const { email } = await criarConta();

    const r = await request(app.getHttpServer())
      .post('/staff/users')
      .set('authorization', `Bearer ${tokenDoAdmin}`)
      .send({ nome: 'Outra pessoa', email, papel: 'vendas', senha: SENHA_NOVA })
      .expect(409);

    expect(r.body.mensagem).toContain('Já existe uma conta');
  });

  it('recusa senha curta antes de tocar no banco', async () => {
    const email = emailDeTeste();
    await request(app.getHttpServer())
      .post('/staff/users')
      .set('authorization', `Bearer ${tokenDoAdmin}`)
      .send({ nome: 'Conta de teste', email, papel: 'suporte', senha: '1234' })
      .expect(400);

    expect(await db.staffUser.findUnique({ where: { email } })).toBeNull();
  });
});

describe('o corte da sessão aberta', () => {
  it('suspender o acesso derruba o token que a pessoa já tinha', async () => {
    const { id, email } = await criarConta();
    const tokenDela = await entrar(email, SENHA_NOVA);

    // Antes: a conta é `suporte` e a fila responde para ela.
    await request(app.getHttpServer())
      .get('/tickets/queue?limite=1')
      .set('authorization', `Bearer ${tokenDela}`)
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/staff/users/${id}`)
      .set('authorization', `Bearer ${tokenDoAdmin}`)
      .send({ status: 'suspenso' })
      .expect(200);

    // Depois: o MESMO token, ainda dentro das 8 h de validade, para de valer.
    // Sem o corte, "suspenso" seria um rótulo no banco por mais oito horas.
    const r = await request(app.getHttpServer())
      .get('/tickets/queue?limite=1')
      .set('authorization', `Bearer ${tokenDela}`)
      .expect(401);
    expect(r.body.mensagem).toContain('administrador');

    // E o login também para, pela porta da frente.
    await entrar(email, SENHA_NOVA, 401);
  });

  it('trocar o papel derruba o token com as permissões antigas', async () => {
    const { id, email } = await criarConta('financeiro');
    const tokenDela = await entrar(email, SENHA_NOVA);

    await request(app.getHttpServer())
      .patch(`/staff/users/${id}`)
      .set('authorization', `Bearer ${tokenDoAdmin}`)
      .send({ papel: 'vendas' })
      .expect(200);

    await request(app.getHttpServer())
      .get('/tickets/queue?limite=1')
      .set('authorization', `Bearer ${tokenDela}`)
      .expect(401);

    const evento = await db.auditLog.findFirst({
      where: { action: 'staff.role_changed', entityId: id },
      orderBy: { id: 'desc' },
    });
    // O antes e o depois da PERMISSÃO, não só o nome do papel: é o que a
    // invariante 1 pede quando diz "alteração de permissão".
    expect((evento!.before as { papel?: string }).papel).toBe('financeiro');
    expect((evento!.after as { papel?: string }).papel).toBe('vendas');
    expect((evento!.before as { permissoes?: string[] }).permissoes).toContain('doc.reveal');
    expect((evento!.after as { permissoes?: string[] }).permissoes).not.toContain('doc.reveal');
  });

  it('redefinir a senha encerra a sessão e não grava a senha no log', async () => {
    const { id, email } = await criarConta();
    const tokenDela = await entrar(email, SENHA_NOVA);
    const outraSenha = 'outra-senha-de-teste-9';

    await request(app.getHttpServer())
      .post(`/staff/users/${id}/password`)
      .set('authorization', `Bearer ${tokenDoAdmin}`)
      .send({ senha: outraSenha, motivo: 'pessoa esqueceu a senha e abriu chamado interno' })
      .expect(201);

    await request(app.getHttpServer())
      .get('/tickets/queue?limite=1')
      .set('authorization', `Bearer ${tokenDela}`)
      .expect(401);

    // A senha nova vale; a antiga, não.
    await entrar(email, SENHA_NOVA, 401);
    expect(await entrar(email, outraSenha)).toBeTruthy();

    const evento = await db.auditLog.findFirst({
      where: { action: 'staff.password_reset', entityId: id },
      orderBy: { id: 'desc' },
    });
    const texto = JSON.stringify(evento!.after);
    expect(texto).not.toContain(outraSenha);
    expect(texto).not.toContain('argon2');
    expect(texto).toContain('chamado interno');
  });
});

describe('as travas que impedem o console de ficar sem dono', () => {
  it('o administrador não altera o próprio papel nem o próprio acesso', async () => {
    const eu = await request(app.getHttpServer())
      .get('/staff/users')
      .set('authorization', `Bearer ${tokenDoAdmin}`)
      .expect(200)
      .then((r) => (r.body as Array<Record<string, unknown>>).find((c) => c.souEu === true));

    for (const corpo of [{ papel: 'suporte' }, { status: 'suspenso' }]) {
      const r = await request(app.getHttpServer())
        .patch(`/staff/users/${eu!.id}`)
        .set('authorization', `Bearer ${tokenDoAdmin}`)
        .send(corpo)
        .expect(403);
      expect(r.body.mensagem).toContain('próprio');
    }

    // Corrigir o próprio nome continua liberado — não é poder, é cadastro.
    await request(app.getHttpServer())
      .patch(`/staff/users/${eu!.id}`)
      .set('authorization', `Bearer ${tokenDoAdmin}`)
      .send({ nome: eu!.nome })
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/staff/users/${eu!.id}`)
      .set('authorization', `Bearer ${tokenDoAdmin}`)
      .expect(403);
  });

  /**
   * A trava do último administrador é a **segunda** barreira, e o cenário deste
   * teste mostra por quê.
   *
   * Com o banco coerente ela não dispara: quem chama a rota é um administrador
   * ativo, então ele mesmo já conta como "o outro que sobrou", e a regra de não
   * mexer em si mesmo garante que ele não se elimine. As duas juntas bastam.
   *
   * Ela existe para quando essa premissa não vale — e ela deixa de valer de um jeito
   * banal: alguém suspende contas **por fora** (um `UPDATE` no Postgres, um script de
   * migração), e quem está com o console aberto segue com token válido por até 8 h.
   * A partir daí, um clique inocente derrubaria o último acesso administrativo que
   * restou, sem ninguém capaz de desfazer. É esse estado que o teste monta.
   */
  it('recusa suspender a última conta que administra o console', async () => {
    const eu = await db.staffUser.findUniqueOrThrow({ where: { email: 'admin' } });
    const ultimo = await criarConta('admin');

    // Todo mundo que administra sai de cena pelo banco, menos a conta-alvo —
    // inclusive a conta de quem está chamando a rota, que continua com o token na mão.
    const derrubados = await db.staffUser.findMany({
      where: {
        deletedAt: null,
        status: 'ativo',
        id: { not: ultimo.id },
        role: { permissions: { has: '*' } },
      },
      select: { id: true },
    });

    try {
      await db.staffUser.updateMany({
        where: { id: { in: derrubados.map((o) => o.id) } },
        data: { status: 'suspenso' },
      });

      const r = await request(app.getHttpServer())
        .patch(`/staff/users/${ultimo.id}`)
        .set('authorization', `Bearer ${tokenDoAdmin}`)
        .send({ status: 'suspenso' })
        .expect(409);
      expect(r.body.mensagem).toContain('única conta que administra');

      // Rebaixar dá na mesma: o que a trava protege é a capacidade de administrar,
      // e não a palavra "suspenso". Remover, idem.
      await request(app.getHttpServer())
        .patch(`/staff/users/${ultimo.id}`)
        .set('authorization', `Bearer ${tokenDoAdmin}`)
        .send({ papel: 'suporte' })
        .expect(409);

      await request(app.getHttpServer())
        .delete(`/staff/users/${ultimo.id}`)
        .set('authorization', `Bearer ${tokenDoAdmin}`)
        .expect(409);

      // A trava é estreita: suspender conta que não administra segue funcionando.
      const comum = await criarConta('suporte');
      await request(app.getHttpServer())
        .patch(`/staff/users/${comum.id}`)
        .set('authorization', `Bearer ${tokenDoAdmin}`)
        .send({ status: 'suspenso' })
        .expect(200);
    } finally {
      await db.staffUser.updateMany({
        where: { id: { in: derrubados.map((o) => o.id) } },
        data: { status: 'ativo' },
      });
      await db.staffUser.update({ where: { id: eu.id }, data: { status: 'ativo' } });
    }
  });
});

describe('remoção', () => {
  it('é lógica: a conta some da lista, o histórico fica e o e-mail não volta', async () => {
    const { id, email } = await criarConta();

    await request(app.getHttpServer())
      .delete(`/staff/users/${id}`)
      .set('authorization', `Bearer ${tokenDoAdmin}`)
      .expect(204);

    const lista = await request(app.getHttpServer())
      .get('/staff/users')
      .set('authorization', `Bearer ${tokenDoAdmin}`)
      .expect(200);
    expect((lista.body as Array<{ id: string }>).some((c) => c.id === id)).toBe(false);

    // A linha continua no banco: ela responde por chamados e por elos de auditoria.
    const noBanco = await db.staffUser.findUniqueOrThrow({ where: { id } });
    expect(noBanco.deletedAt).not.toBeNull();

    await entrar(email, SENHA_NOVA, 401);

    // Recriar com o mesmo e-mail é recusado, e a mensagem diz por quê em vez de
    // mandar "tente de novo" para um erro que não muda sozinho.
    const r = await request(app.getHttpServer())
      .post('/staff/users')
      .set('authorization', `Bearer ${tokenDoAdmin}`)
      .send({ nome: 'Outra pessoa', email, papel: 'suporte', senha: SENHA_NOVA })
      .expect(409);
    expect(r.body.mensagem).toContain('removida');
  });
});
