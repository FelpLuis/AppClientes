import { describe, expect, it, vi } from 'vitest';
import { textoDoIxc } from './ixc.acoes';
import { FaturaDeOutroContrato } from './portas';
import { estaBloqueado, fimDoDia, IxcRealNoErp, paraFatura } from './ixc.real';

/**
 * O que estes testes seguram é o que custou caro descobrir em produção (contrato
 * 14277, 23/09/2026): o IXC **desbloqueia contrato ativo sem reclamar** e gasta o
 * desbloqueio de confiança do cliente. Quem impede isso é o adaptador.
 */

type Contrato = { status_internet: string; nao_bloquear_ate?: string };

function montar(contratos: Contrato[], respostaDoIxc = { ok: true, mensagem: 'ok' }) {
  const redis = new Map<string, string>();
  const http = {
    listar: vi.fn(async () => ({ registros: [contratos.shift() ?? contratos.at(-1)], total: 1 })),
  };
  const acoes = { desbloqueioDeConfianca: vi.fn(async () => respostaDoIxc) };
  const uow = {
    executar: vi.fn(async (_ator: unknown, f: (tx: unknown) => unknown) =>
      f({ contract: { findFirst: async () => ({ ixcContractId: 14277n }) } }),
    ),
  };
  const cliente = {
    get: async (k: string) => redis.get(k) ?? null,
    set: async (k: string, v: string, ...opcoes: unknown[]) => {
      if (opcoes.includes('NX') && redis.has(k)) return null;
      redis.set(k, v);
      return 'OK';
    },
    del: async (k: string) => (redis.delete(k) ? 1 : 0),
  };
  const cobranca = {
    boletoPdf: vi.fn(async () => Buffer.from('%PDF-1.7')),
    pix: vi.fn(async () => ({ copiaECola: '000201...', qrCodePngBase64: null })),
  };
  const adaptador = new IxcRealNoErp(
    http as never,
    acoes as never,
    cobranca as never,
    uow as never,
    { cliente } as never,
  );
  return { adaptador, acoes, redis, http, cobranca };
}

describe('desbloqueio de confiança no IXC', () => {
  it('contrato ativo nunca chega à chamada de desbloqueio', async () => {
    const { adaptador, acoes } = montar([{ status_internet: 'A' }]);

    const r = await adaptador.liberarSinalPor48h('contrato-1', 'chave-1');

    expect(acoes.desbloqueioDeConfianca).not.toHaveBeenCalled();
    expect(r.aceita).toBe(false);
    expect(r.motivo).toContain('não está bloqueado');
  });

  it('contrato bloqueado desbloqueia e devolve o prazo que o IXC gravou', async () => {
    const { adaptador, acoes } = montar([
      { status_internet: 'FA' },
      { status_internet: 'A', nao_bloquear_ate: '2026-09-24' },
    ]);

    const r = await adaptador.liberarSinalPor48h('contrato-1', 'chave-1');

    expect(acoes.desbloqueioDeConfianca).toHaveBeenCalledWith('14277');
    expect(r).toMatchObject({ aceita: true, simulado: false });
    // Fim do dia em São Paulo: 23:59:59-03:00 é 02:59:59 do dia seguinte em UTC.
    expect(r.expiraEm?.toISOString()).toBe('2026-09-25T02:59:59.000Z');
  });

  it('repetir a mesma chave não chama o IXC de novo', async () => {
    const { adaptador, acoes } = montar([
      { status_internet: 'CM' },
      { status_internet: 'A', nao_bloquear_ate: '2026-09-24' },
    ]);

    const primeira = await adaptador.liberarSinalPor48h('contrato-1', 'mesma-chave');
    const segunda = await adaptador.liberarSinalPor48h('contrato-1', 'mesma-chave');

    expect(acoes.desbloqueioDeConfianca).toHaveBeenCalledTimes(1);
    expect(segunda).toEqual(primeira);
  });

  it('recusa do IXC vira motivo para o cliente, sem caixa alta', async () => {
    const { adaptador } = montar([{ status_internet: 'CA' }], {
      ok: false,
      mensagem: textoDoIxc('O DESBLOQUEIO DE CONFIANÇA NÃO ESTÁ DISPONÍVEL. PAGUE O TÍTULO.'),
    });

    const r = await adaptador.liberarSinalPor48h('contrato-1', 'chave-1');

    expect(r.aceita).toBe(false);
    expect(r.motivo).toBe('O desbloqueio de confiança não está disponível. Pague o título.');
  });

  it('dois pedidos ao mesmo tempo no mesmo contrato não viram duas chamadas', async () => {
    const { adaptador, redis } = montar([{ status_internet: 'FA' }]);
    redis.set('ixc:liberacao:trava:contrato-1', '1');

    await expect(adaptador.liberarSinalPor48h('contrato-1', 'outra-chave')).rejects.toMatchObject({
      tipo: 'recusado',
    });
  });
});

describe('leitura do contrato no IXC', () => {
  it('só bloqueio manual, automático e financeiro contam como bloqueado', () => {
    expect(['CM', 'CA', 'FA'].map((s) => estaBloqueado({ status_internet: s }))).toEqual([
      true,
      true,
      true,
    ]);
    expect(['A', 'D', 'AA', ''].map((s) => estaBloqueado({ status_internet: s }))).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });

  it('data vazia do IXC não vira prazo', () => {
    expect(fimDoDia('0000-00-00')).toBeNull();
    expect(fimDoDia('')).toBeNull();
    expect(fimDoDia(undefined)).toBeNull();
  });
});

describe('faturas, boleto e PIX', () => {
  /** O título que o IXC devolve na conferência de dono. */
  const titulo = (idContrato: string, status = 'A') => ({
    id: '516361',
    id_contrato: idContrato,
    status,
    valor: '79.90',
    valor_aberto: '79.90',
  });

  it('boleto de fatura de outro contrato não é gerado', async () => {
    // Sem esta trava, trocar o número da fatura na chamada daria o boleto — nome,
    // endereço, valor — de outro cliente.
    const { adaptador, http, cobranca } = montar([]);
    http.listar.mockResolvedValue({ registros: [titulo('99999')], total: 1 } as never);

    await expect(adaptador.boletoPdf('contrato-1', '516361')).rejects.toBeInstanceOf(
      FaturaDeOutroContrato,
    );
    expect(cobranca.boletoPdf).not.toHaveBeenCalled();
  });

  it('PIX de fatura já paga não é gerado', async () => {
    const { adaptador, http, cobranca } = montar([]);
    http.listar.mockResolvedValue({ registros: [titulo('14277', 'R')], total: 1 } as never);

    await expect(adaptador.pix('contrato-1', '516361')).rejects.toBeInstanceOf(
      FaturaDeOutroContrato,
    );
    expect(cobranca.pix).not.toHaveBeenCalled();
  });

  it('fatura do próprio contrato gera PIX com o valor em aberto', async () => {
    const { adaptador, http, cobranca } = montar([]);
    http.listar.mockResolvedValue({ registros: [titulo('14277')], total: 1 } as never);

    const pix = await adaptador.pix('contrato-1', '516361');

    expect(cobranca.pix).toHaveBeenCalledWith('516361');
    expect(pix.valorCentavos).toBe(7990);
  });

  it('número de fatura que não é número nem chega ao IXC', async () => {
    const { adaptador, http } = montar([]);
    await expect(adaptador.boletoPdf('contrato-1', '1 OR 1=1')).rejects.toBeInstanceOf(
      FaturaDeOutroContrato,
    );
    expect(http.listar).not.toHaveBeenCalled();
  });

  it('título vira fatura: vencida, aberta e paga, sem código para copiar na paga', () => {
    const hoje = '2026-09-23';
    const base = { id: '1', valor: '79.90', valor_aberto: '79.90', linha_digitavel: '0019...' };
    expect(paraFatura({ ...base, status: 'A', data_vencimento: '2026-09-15' }, hoje)).toMatchObject({
      situacao: 'vencida',
      valorEmAbertoCentavos: 7990,
      linhaDigitavel: '0019...',
    });
    expect(paraFatura({ ...base, status: 'A', data_vencimento: '2026-10-15' }, hoje).situacao).toBe(
      'aberta',
    );
    expect(
      paraFatura(
        { ...base, status: 'R', valor_aberto: '0.00', data_vencimento: '2026-08-17', pagamento_data: '2026-08-10' },
        hoje,
      ),
    ).toMatchObject({ situacao: 'paga', valorEmAbertoCentavos: 0, pagaEm: '2026-08-10', linhaDigitavel: null });
  });
});
