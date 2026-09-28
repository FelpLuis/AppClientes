import { describe, expect, it, vi } from 'vitest';
import { criarPapel, editarPapel } from '@updown/contracts';
import { ClubeDoPainelService } from '../administracao/clube.service';
import { PapeisService } from './papeis.service';

/**
 * As travas dos papéis de acesso e da exclusão pelo painel (24/09/2026): as que um
 * clique errado transformaria em console sem dono ou em parceiro excluído que
 * continua dando baixa em cupom.
 */

function uowCom(tx: Record<string, unknown>) {
  const auditar = vi.fn(async () => undefined);
  return {
    auditar,
    uow: { executar: vi.fn(async (_ator: unknown, f: (t: unknown, a: unknown) => unknown) => f(tx, auditar)) },
  };
}

const ator = { kind: 'staff', id: 'eu' } as never;
const sessoes = () => ({ revogar: vi.fn(async () => undefined) });

const papelAdmin = { id: 'r-adm', key: 'admin', name: 'Administrador', permissions: ['*'], channels: ['*'] };

describe('contrato do papel', () => {
  it('recusa permissão fora do catálogo — string inventada não autoriza nada, ou tudo', () => {
    const r = criarPapel.safeParse({ chave: 'caixa', nome: 'Caixa', permissoes: ['doc.revela'], canais: [] });
    expect(r.success).toBe(false);
  });

  it('aceita coringa de uma área que existe e recusa de área que não existe', () => {
    expect(editarPapel.safeParse({ permissoes: ['ticket.*'] }).success).toBe(true);
    expect(editarPapel.safeParse({ permissoes: ['financas.*'] }).success).toBe(false);
  });

  it('"todos os departamentos" engole os demais', () => {
    const r = criarPapel.parse({ chave: 'sup', nome: 'Supervisão', permissoes: ['ticket.read'], canais: ['suporte', '*'] });
    expect(r.canais).toEqual(['*']);
  });
});

describe('papéis de acesso', () => {
  it('não exclui papel que ainda tem conta, e diz quantas', async () => {
    const update = vi.fn();
    const { uow } = uowCom({
      role: { findFirst: async () => papelAdmin, update },
      staffUser: { count: async () => 2 },
    });
    const servico = new PapeisService(uow as never, sessoes() as never);

    await expect(servico.excluir(ator, 'admin')).rejects.toMatchObject({
      response: { mensagem: expect.stringContaining('Ainda há 2 contas') },
    });
    expect(update).not.toHaveBeenCalled();
  });

  it('exclui papel vazio de forma lógica, com elo na auditoria', async () => {
    const update = vi.fn();
    const { uow, auditar } = uowCom({
      role: { findFirst: async () => ({ ...papelAdmin, key: 'caixa' }), update },
      staffUser: { count: async () => 0 },
    });
    const servico = new PapeisService(uow as never, sessoes() as never);

    await servico.excluir(ator, 'caixa');

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ deletedAt: expect.any(Date) }) }),
    );
    expect(auditar).toHaveBeenCalledWith(expect.objectContaining({ action: 'staff.role_removed' }));
  });

  it('não tira o poder de administrar quando não sobra administrador em outro papel', async () => {
    const update = vi.fn();
    const { uow } = uowCom({
      role: { findFirst: async () => papelAdmin, update },
      staffUser: {
        // Quem edita não é do papel; fora dele, só gente sem `staff.write`.
        findMany: vi
          .fn()
          .mockResolvedValueOnce([{ id: 'outra' }])
          .mockResolvedValueOnce([{ role: { permissions: ['ticket.read'] } }]),
      },
    });
    const servico = new PapeisService(uow as never, sessoes() as never);

    await expect(servico.editar(ator, 'admin', { permissoes: ['ticket.read'] })).rejects.toMatchObject({
      response: { mensagem: expect.stringContaining('único papel') },
    });
    expect(update).not.toHaveBeenCalled();
  });

  it('não deixa tirar do próprio papel o poder de administrar', async () => {
    const { uow } = uowCom({
      role: { findFirst: async () => papelAdmin, update: vi.fn() },
      staffUser: { findMany: async () => [{ id: 'eu' }] },
    });
    const servico = new PapeisService(uow as never, sessoes() as never);

    await expect(servico.editar(ator, 'admin', { permissoes: ['ticket.read'] })).rejects.toMatchObject({
      response: { mensagem: expect.stringContaining('seu próprio papel') },
    });
  });

  it('mudar permissão corta a sessão de todas as contas do papel', async () => {
    const s = sessoes();
    const { uow } = uowCom({
      role: {
        findFirst: async () => ({ ...papelAdmin, key: 'suporte', permissions: ['ticket.read'] }),
        update: async () => ({ ...papelAdmin, key: 'suporte', permissions: ['ticket.read', 'ticket.reply'] }),
      },
      staffUser: { count: async () => 2, findMany: async () => [{ id: 'a' }, { id: 'b' }] },
    });
    const servico = new PapeisService(uow as never, s as never);

    await servico.editar(ator, 'suporte', { permissoes: ['ticket.read', 'ticket.reply'] });

    expect(s.revogar).toHaveBeenCalledWith('a');
    expect(s.revogar).toHaveBeenCalledWith('b');
  });
});

describe('exclusão do parceiro', () => {
  it('leva ofertas e acessos junto, e corta a sessão aberta do painel do parceiro', async () => {
    const s = sessoes();
    const ofertas = vi.fn(async () => ({ count: 1 }));
    const acessos = vi.fn(async () => ({ count: 1 }));
    const { uow } = uowCom({
      partner: { findFirst: async () => ({ id: 'p1', name: 'Pizzaria', status: 'ativo' }), update: vi.fn() },
      offer: { updateMany: ofertas },
      partnerUser: { findMany: async () => [{ id: 'u1' }], updateMany: acessos },
    });
    const servico = new ClubeDoPainelService(uow as never, s as never);

    await servico.excluirParceiro(ator, 'p1');

    expect(ofertas).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ deletedAt: expect.any(Date) }) }),
    );
    expect(acessos).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'suspenso' }) }),
    );
    expect(s.revogar).toHaveBeenCalledWith('u1');
  });
});
