import { describe, expect, it } from 'vitest';
import { avaliarChecagens, avaliarStatusOficial, rodadaSuspeita, type Checagem } from './avaliacao';

const agora = new Date('2026-09-30T15:00:00Z');

/** Histórico com uma checagem por minuto, a mais recente primeiro. */
function historico(...itens: Array<[ok: boolean, ms: number | null]>): Checagem[] {
  return itens.map(([ok, ms], i) => ({ ok, ms, em: new Date(agora.getTime() - i * 60_000).toISOString() }));
}

describe('avaliarChecagens', () => {
  it('respondendo normal é online, com o tempo da última resposta', () => {
    const a = avaliarChecagens(historico([true, 120], [true, 110], [true, 130]), agora);
    expect(a.situacao).toBe('online');
    expect(a.latenciaMs).toBe(120);
    expect(a.detalhe).toContain('120 ms');
  });

  it('três falhas seguidas é fora do ar', () => {
    const a = avaliarChecagens(historico([false, null], [false, null], [false, null], [true, 100]), agora);
    expect(a.situacao).toBe('fora');
  });

  it('uma falha agora ainda não é "fora": é instável', () => {
    expect(avaliarChecagens(historico([false, null], [true, 100], [true, 100]), agora).situacao).toBe('instavel');
  });

  it('duas falhas nos últimos 10 minutos é instável, mesmo respondendo agora', () => {
    const a = avaliarChecagens(historico([true, 100], [false, null], [true, 100], [false, null]), agora);
    expect(a.situacao).toBe('instavel');
    expect(a.detalhe).toContain('Falhou 2');
  });

  it('muito mais lento que o normal dele é instável', () => {
    const a = avaliarChecagens(historico([true, 2400], [true, 200], [true, 220], [true, 210]), agora);
    expect(a.situacao).toBe('instavel');
    expect(a.detalhe).toContain('devagar');
  });

  it('lento, mas dentro do normal do próprio serviço, continua online', () => {
    // 900 ms seria alarme para o Google e é o dia a dia de outro serviço.
    expect(avaliarChecagens(historico([true, 950], [true, 900], [true, 880], [true, 920]), agora).situacao).toBe('online');
  });

  it('sem checagem nos últimos 10 minutos é "sem dados", nunca o verde de antes', () => {
    const velho: Checagem[] = [{ ok: true, ms: 100, em: new Date(agora.getTime() - 30 * 60_000).toISOString() }];
    expect(avaliarChecagens(velho, agora).situacao).toBe('sem_dados');
    expect(avaliarChecagens([], agora).situacao).toBe('sem_dados');
  });
});

describe('avaliarStatusOficial', () => {
  it.each([
    ['none', 'online'],
    ['minor', 'instavel'],
    ['maintenance', 'instavel'],
    ['major', 'fora'],
    ['critical', 'fora'],
    [null, 'sem_dados'],
    ['qualquer-coisa', 'sem_dados'],
  ])('indicador %s vira %s', (indicador, situacao) => {
    expect(avaliarStatusOficial('Discord', indicador, agora.toISOString()).situacao).toBe(situacao);
  });
});

describe('rodadaSuspeita', () => {
  it('quase tudo falhando junto é problema da nossa saída', () => {
    expect(rodadaSuspeita([false, false, false, false, true])).toBe(true);
  });

  it('um ou dois serviços falhando é notícia de verdade', () => {
    expect(rodadaSuspeita([false, true, true, true, true, true, true])).toBe(false);
    expect(rodadaSuspeita([false, false, true, true, true, true, true])).toBe(false);
  });
});
