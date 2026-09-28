import { describe, expect, it } from 'vitest';
import { classificarStatusDaOnu } from './ixc.fibra';

describe('classificarStatusDaOnu', () => {
  it('reconhece falta de energia pelo dying gasp da ZTE', () => {
    expect(classificarStatusDaOnu('DyingGasp')).toBe('sem_energia');
    expect(classificarStatusDaOnu('Dying Gasp')).toBe('sem_energia');
    expect(classificarStatusDaOnu('Sem energia')).toBe('sem_energia');
  });

  it('reconhece LOS como fibra sem sinal', () => {
    expect(classificarStatusDaOnu('LOS')).toBe('sem_sinal');
    expect(classificarStatusDaOnu('los')).toBe('sem_sinal');
    expect(classificarStatusDaOnu('Sem sinal')).toBe('sem_sinal');
  });

  it('não chuta o motivo do que não conhece', () => {
    // "offline" e "working" não dizem por que caiu; "close" contém "los" no meio da
    // palavra e não pode virar LOS.
    for (const v of ['', 'OffLine', 'working', 'close', 'desconhecido']) {
      expect(classificarStatusDaOnu(v)).toBe('desconhecido');
    }
  });
});
