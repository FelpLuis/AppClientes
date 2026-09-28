import { describe, expect, it, vi } from 'vitest';
import { CampanhasService, situacaoDaCampanha } from './campanhas.service';

/**
 * Campanhas da home: o que impede um cartão quebrado ou fora de hora na home de
 * todos os assinantes.
 */

function uowCom(tx: Record<string, unknown>) {
  const auditar = vi.fn(async () => undefined);
  return {
    auditar,
    uow: { executar: vi.fn(async (_ator: unknown, f: (t: unknown, a: unknown) => unknown) => f(tx, auditar)) },
  };
}

const ator = { kind: 'staff', id: 'admin' } as never;
const agora = new Date('2026-09-25T12:00:00Z');
const antes = new Date('2026-09-20T12:00:00Z');
const depois = new Date('2026-09-30T12:00:00Z');

describe('situação da campanha', () => {
  it('sem publicação é rascunho, mesmo dentro do período', () => {
    expect(situacaoDaCampanha({ publishedAt: null, startsAt: antes, endsAt: depois }, agora)).toBe('rascunho');
  });

  it('publicada e dentro do período está no ar', () => {
    expect(situacaoDaCampanha({ publishedAt: antes, startsAt: antes, endsAt: null }, agora)).toBe('no_ar');
  });

  it('publicada antes de começar fica agendada', () => {
    expect(situacaoDaCampanha({ publishedAt: antes, startsAt: depois, endsAt: null }, agora)).toBe('agendada');
  });

  it('passou do fim sai do ar sozinha, sem ninguém rodar nada', () => {
    expect(situacaoDaCampanha({ publishedAt: antes, startsAt: antes, endsAt: agora }, agora)).toBe('encerrada');
  });
});

describe('publicar campanha', () => {
  const campanha = { id: 'c1', imageKey: 'campanhas/c1/imagem.png', publishedAt: null };

  it('recusa publicar sem a imagem no armazenamento', async () => {
    const update = vi.fn();
    const { uow } = uowCom({ campaign: { findFirst: async () => campanha, update } });
    const armazenamento = { lerInicio: async () => null };
    const servico = new CampanhasService(uow as never, armazenamento as never);

    await expect(servico.editar(ator, 'c1', { publicada: true })).rejects.toMatchObject({
      response: { mensagem: expect.stringContaining('Envie a imagem') },
    });
    expect(update).not.toHaveBeenCalled();
  });

  it('recusa arquivo que não é imagem, mesmo com extensão .png', async () => {
    const update = vi.fn();
    const { uow } = uowCom({ campaign: { findFirst: async () => campanha, update } });
    // `%PDF` — o navegador disse image/png no PUT, os bytes dizem outra coisa.
    const armazenamento = { lerInicio: async () => Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d]) };
    const servico = new CampanhasService(uow as never, armazenamento as never);

    await expect(servico.editar(ator, 'c1', { publicada: true })).rejects.toMatchObject({
      response: { mensagem: expect.stringContaining('não é uma imagem') },
    });
    expect(update).not.toHaveBeenCalled();
  });

  it('ação "link" sem endereço não é gravada', async () => {
    const update = vi.fn();
    const { uow } = uowCom({
      campaign: {
        findFirst: async () => ({ ...campanha, action: 'nenhuma', linkUrl: null, startsAt: antes, endsAt: null }),
        update,
      },
    });
    const servico = new CampanhasService(uow as never, {} as never);

    await expect(servico.editar(ator, 'c1', { acao: 'link' })).rejects.toMatchObject({
      response: { mensagem: expect.stringContaining('link') },
    });
    expect(update).not.toHaveBeenCalled();
  });
});
