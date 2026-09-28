import { describe, expect, it } from 'vitest';
import { avaliarLiberacao, type SituacaoDoContrato } from './politica-liberacao';

const limites = { maximoPorAno: 3, carenciaEmDias: 30 };
const diasAtras = (n: number) => new Date(Date.now() - n * 86400_000);

const base: SituacaoDoContrato = {
  concedidasNoAno: 0,
  ultimaConcedidaEm: null,
  temAtiva: false,
  ativaAte: null,
  vencidaSemPagamento: false,
  contratoCancelado: false,
  bloqueado: true,
};

describe('liberação de 48 h', () => {
  it('cliente sem histórico pode pedir', () => {
    expect(avaliarLiberacao(base, limites)).toEqual({ pode: true, restantesNoAno: 3 });
  });

  it('contrato que não está bloqueado não recebe desbloqueio', () => {
    // O IXC desbloqueia contrato ativo sem reclamar e gasta o desbloqueio de
    // confiança do cliente. Quem segura é esta regra.
    const r = avaliarLiberacao({ ...base, bloqueado: false }, limites);
    expect(r.pode).toBe(false);
    expect(r).toMatchObject({ motivo: expect.stringContaining('não está bloqueado') });
  });

  it('mostra quantas restam no ano', () => {
    const r = avaliarLiberacao({ ...base, concedidasNoAno: 2, ultimaConcedidaEm: diasAtras(60) }, limites);
    expect(r).toMatchObject({ pode: true, restantesNoAno: 1 });
  });

  it('recusa quando o limite do ano acabou', () => {
    const r = avaliarLiberacao(
      { ...base, concedidasNoAno: 3, ultimaConcedidaEm: diasAtras(60) },
      limites,
    );
    expect(r.pode).toBe(false);
    expect(r).toMatchObject({ restantesNoAno: 0 });
    if (!r.pode) expect(r.motivo).toContain('3 liberações');
  });

  it('respeita a carência entre liberações', () => {
    const r = avaliarLiberacao({ ...base, concedidasNoAno: 1, ultimaConcedidaEm: diasAtras(10) }, limites);
    expect(r.pode).toBe(false);
    if (!r.pode) expect(r.motivo).toContain('próxima liberação');
  });

  it('libera depois de passada a carência', () => {
    const r = avaliarLiberacao({ ...base, concedidasNoAno: 1, ultimaConcedidaEm: diasAtras(31) }, limites);
    expect(r.pode).toBe(true);
  });

  it('bloqueia quem tem liberação vencida sem pagamento', () => {
    // §4.3: confiamos uma vez e não fomos pagos.
    const r = avaliarLiberacao(
      { ...base, concedidasNoAno: 1, ultimaConcedidaEm: diasAtras(90), vencidaSemPagamento: true },
      limites,
    );
    expect(r.pode).toBe(false);
    if (!r.pode) expect(r.motivo).toContain('fatura continua em aberto');
  });

  it('quem já está liberado ouve isso, não uma recusa seca', () => {
    const ate = new Date(Date.now() + 3600_000);
    const r = avaliarLiberacao({ ...base, concedidasNoAno: 1, temAtiva: true, ativaAte: ate }, limites);
    expect(r.pode).toBe(false);
    if (!r.pode) {
      expect(r.motivo).toContain('já está com o sinal liberado');
      expect(r.proximaEm).toEqual(ate);
    }
  });

  it('contrato cancelado não recebe liberação', () => {
    const r = avaliarLiberacao({ ...base, contratoCancelado: true }, limites);
    expect(r.pode).toBe(false);
    if (!r.pode) expect(r.restantesNoAno).toBe(0);
  });

  it('a ordem das recusas: liberação ativa vem antes do limite anual', () => {
    // Quem está liberado e já usou as 3 precisa ouvir "você já está liberado",
    // não "acabaram as suas liberações" — a segunda frase assusta à toa.
    const r = avaliarLiberacao(
      { ...base, concedidasNoAno: 3, temAtiva: true, ativaAte: new Date(Date.now() + 3600_000) },
      limites,
    );
    if (!r.pode) expect(r.motivo).toContain('já está com o sinal liberado');
  });
});
