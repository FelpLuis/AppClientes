import { describe, expect, it, vi } from 'vitest';
import type { ClienteFcm, MensagemFcm, ResultadoDoEnvio } from './fcm';
import { NotificacoesWorker } from './notificacoes.worker';

/**
 * O worker decide quem recebe e o que acontece quando o Google falha. Os dois erros
 * caros: tocar duas vezes o mesmo celular, e perder o aviso sem tentar de novo.
 */

function montar(tx: Record<string, unknown>, respostas: (m: MensagemFcm) => Promise<ResultadoDoEnvio>) {
  const auditar = vi.fn(async () => undefined);
  const uow = { executar: vi.fn(async (_a: unknown, f: (t: unknown, a: unknown) => unknown) => f(tx, auditar)) };
  const armazenamento = { urlParaLerPor: vi.fn(async () => 'https://s3/img.jpg') };
  const worker = new NotificacoesWorker(uow as never, armazenamento as never);
  const enviar = vi.fn(respostas);
  worker.usarCliente({ enviar } as unknown as ClienteFcm);
  return { worker, enviar, auditar };
}

function txDeMensagem(aparelhos: { id: string; pushToken: string }[], lida = false) {
  return {
    message: {
      findFirst: vi.fn(async () => ({
        id: 'm1',
        body: 'Seu técnico chega às 14h.',
        metadata: { origem: 'noc', atendente: 'Ana' },
        readAt: lida ? new Date() : null,
      })),
    },
    ticket: { findUnique: vi.fn(async () => ({ customerId: 'cli1', protocol: '2026-000123' })) },
    mediaObject: { count: vi.fn(async () => 0) },
    appInstall: { findMany: vi.fn(async () => aparelhos), updateMany: vi.fn(async () => ({ count: 1 })) },
  };
}

const tarefa = { ticketId: 'ch1', mensagemId: 'm1' };

describe('aviso de mensagem', () => {
  it('manda para cada celular do cliente e apaga o token de quem desinstalou', async () => {
    const tx = txDeMensagem([
      { id: 'a1', pushToken: 'vivo' },
      { id: 'a2', pushToken: 'morto' },
    ]);
    const { worker, enviar } = montar(tx, async (m) => (m.token === 'morto' ? 'destino_invalido' : 'enviado'));
    await worker.mensagem(tarefa, 'req');

    expect(enviar).toHaveBeenCalledTimes(2);
    expect(enviar.mock.calls[0]![0].notification.title).toBe('Ana · Atendimento UpDown');
    expect(tx.appInstall.updateMany).toHaveBeenCalledWith({ where: { id: { in: ['a2'] } }, data: { pushToken: null } });
  });

  it('só procura aparelho com sessão viva', async () => {
    const tx = txDeMensagem([]);
    const { worker, enviar } = montar(tx, async () => 'enviado');
    await worker.mensagem(tarefa, 'req');
    const filtro = (tx.appInstall.findMany.mock.calls[0] as unknown as [{ where: Record<string, unknown> }])[0].where;
    expect(filtro).toMatchObject({ customerId: 'cli1', revokedAt: null, pushToken: { not: null } });
    expect(filtro.authSessions).toBeDefined();
    expect(enviar).not.toHaveBeenCalled();
  });

  it('mensagem já lida não toca: o cliente estava olhando a conversa', async () => {
    const { worker, enviar } = montar(txDeMensagem([{ id: 'a1', pushToken: 'vivo' }], true), async () => 'enviado');
    await worker.mensagem(tarefa, 'req');
    expect(enviar).not.toHaveBeenCalled();
  });

  it('nenhum celular recebeu: lança, para a fila tentar de novo', async () => {
    const tx = txDeMensagem([{ id: 'a1', pushToken: 'vivo' }]);
    const { worker } = montar(tx, async () => {
      throw new Error('FCM respondeu 503');
    });
    await expect(worker.mensagem(tarefa, 'req')).rejects.toThrow(/503/);
  });

  it('um recebeu e outro falhou: não repete (o primeiro tocaria duas vezes)', async () => {
    const tx = txDeMensagem([
      { id: 'a1', pushToken: 'vivo' },
      { id: 'a2', pushToken: 'instavel' },
    ]);
    const { worker } = montar(tx, async (m) => {
      if (m.token === 'instavel') throw new Error('FCM respondeu 503');
      return 'enviado';
    });
    await expect(worker.mensagem(tarefa, 'req')).resolves.toBeUndefined();
  });
});

describe('aviso de campanha', () => {
  const linha = {
    id: 'c1',
    kind: 'sorteio',
    title: '1 ano de internet grátis',
    subtitle: null,
    imageKey: 'campanhas/c1/imagem.jpg',
    endsAt: null,
  };

  function txDeCampanha(reservou: boolean) {
    return {
      campaign: {
        updateMany: vi.fn(async () => ({ count: reservou ? 1 : 0 })),
        findUniqueOrThrow: vi.fn(async () => linha),
      },
    };
  }

  it('reserva, manda para o tópico com a imagem e audita', async () => {
    const tx = txDeCampanha(true);
    const { worker, enviar, auditar } = montar(tx, async () => 'enviado');
    await worker.campanha({ campanhaId: 'c1' }, 'req');

    const reserva = (tx.campaign.updateMany.mock.calls[0] as unknown as [{ where: Record<string, unknown> }])[0];
    expect(reserva.where).toMatchObject({ id: 'c1', notifiedAt: null, deletedAt: null });
    expect(enviar.mock.calls[0]![0]).toMatchObject({ topic: 'campanhas', notification: { image: 'https://s3/img.jpg' } });
    expect(auditar).toHaveBeenCalledWith(expect.objectContaining({ action: 'campaign.notify', entityId: 'c1' }));
  });

  it('já avisada, tirada do ar ou ainda não começada: não envia', async () => {
    const { worker, enviar } = montar(txDeCampanha(false), async () => 'enviado');
    await worker.campanha({ campanhaId: 'c1' }, 'req');
    expect(enviar).not.toHaveBeenCalled();
  });

  it('Google falhou: devolve a reserva e lança, para a próxima tentativa poder enviar', async () => {
    const tx = txDeCampanha(true);
    const { worker } = montar(tx, async () => {
      throw new Error('FCM respondeu 503');
    });
    await expect(worker.campanha({ campanhaId: 'c1' }, 'req')).rejects.toThrow(/503/);
    const devolucao = (tx.campaign.updateMany.mock.calls[1] as unknown as [{ data: unknown }])[0];
    expect(devolucao.data).toEqual({ notifiedAt: null });
  });
});
