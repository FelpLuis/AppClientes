import { describe, expect, it, vi } from 'vitest';
import { ClubeDoPainelService } from './clube.service';
import { EngajamentoDoPainelService } from './engajamento.service';
import { VideosDoPainelService } from './videos.service';

/**
 * As travas do painel que protegem o negócio — as que um clique errado no painel
 * transformaria em problema com cliente ou com a lei.
 */

/** Unidade de trabalho falsa: roda a função com o `tx` dado e uma auditoria espiã. */
function uowCom(tx: Record<string, unknown>) {
  const auditar = vi.fn(async () => undefined);
  return {
    auditar,
    uow: { executar: vi.fn(async (_ator: unknown, f: (t: unknown, a: unknown) => unknown) => f(tx, auditar)) },
  };
}

const ator = { kind: 'staff', id: 'admin' } as never;

describe('sorteio pelo painel', () => {
  it('não edita sorteio já comprometido: mudaria o que a prova pública garante', async () => {
    const update = vi.fn();
    const { uow } = uowCom({
      raffle: { findFirst: async () => ({ id: 's1', status: 'comprometido' }), update },
    });
    const servico = new EngajamentoDoPainelService(uow as never, {} as never);

    await expect(servico.editarSorteio(ator, 's1', { premio: 'Outro prêmio' })).rejects.toMatchObject({
      response: { mensagem: expect.stringContaining('já foi comprometido') },
    });
    expect(update).not.toHaveBeenCalled();
  });
});

describe('recompensa de indicação', () => {
  it('só credita recompensa aprovada — pendente ainda não virou cliente pagante', async () => {
    const update = vi.fn();
    const { uow } = uowCom({
      referral: {
        findFirst: async () => ({ id: 'r1', rewardStatus: 'pendente', reward: null }),
        update,
      },
      referralReward: { update },
    });
    const servico = new EngajamentoDoPainelService(uow as never, {} as never);

    await expect(
      servico.creditarIndicacao(ator, 'r1', { referenciaNoIxc: 'LANC-123' }),
    ).rejects.toMatchObject({ response: { mensagem: expect.stringContaining('aprovada') } });
    expect(update).not.toHaveBeenCalled();
  });

  it('não recusa indicação já creditada sem estorno no IXC', async () => {
    const update = vi.fn();
    const { uow } = uowCom({
      referral: {
        findFirst: async () => ({ id: 'r1', reward: { id: 'w1', status: 'creditado' } }),
        update,
      },
    });
    const servico = new EngajamentoDoPainelService(uow as never, {} as never);

    await expect(servico.recusarIndicacao(ator, 'r1', { motivo: 'Fraude confirmada' })).rejects.toMatchObject({
      response: { mensagem: expect.stringContaining('Estorne') },
    });
    expect(update).not.toHaveBeenCalled();
  });
});

describe('vídeo pelo painel', () => {
  it('não publica vídeo sem o arquivo: seria botão que não toca', async () => {
    const update = vi.fn();
    const { uow } = uowCom({
      video: { findFirst: async () => ({ id: 'v1', hlsKey: 'videos/v1/video.mp4' }), update },
    });
    const armazenamento = { estatisticas: async () => null };
    const servico = new VideosDoPainelService(uow as never, armazenamento as never);

    await expect(servico.editar(ator, 'v1', { publicado: true })).rejects.toMatchObject({
      response: { mensagem: expect.stringContaining('Envie o arquivo') },
    });
    expect(update).not.toHaveBeenCalled();
  });

  it('recusa vídeo que não é MP4', async () => {
    const servico = new VideosDoPainelService(uowCom({}).uow as never, {} as never);
    await expect(
      servico.pedirEnvio(ator, 'v1', { tipo: 'video', contentType: 'image/png', tamanhoBytes: 10 }),
    ).rejects.toMatchObject({ response: { mensagem: expect.stringContaining('MP4') } });
  });
});

describe('parceiro do clube', () => {
  it('suspender o parceiro pausa as ofertas publicadas dele', async () => {
    const pausar = vi.fn(async () => ({ count: 2 }));
    const { uow } = uowCom({
      partner: {
        findFirst: async () => ({ id: 'p1' }),
        update: vi.fn(),
        findMany: async () => [],
      },
      offer: { updateMany: pausar },
    });
    const servico = new ClubeDoPainelService(uow as never, { revogar: vi.fn() } as never);

    await servico.editarParceiro(ator, 'p1', { status: 'suspenso' }).catch(() => undefined);

    expect(pausar).toHaveBeenCalledWith({
      where: { partnerId: 'p1', status: 'publicada' },
      data: expect.objectContaining({ status: 'pausada' }),
    });
  });
});
