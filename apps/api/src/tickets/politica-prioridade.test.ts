import { describe, expect, it } from 'vitest';
import { PRIORIDADE_MAXIMA, PRIORIDADE_PADRAO, calcularPrioridade, calcularSla } from './politica-prioridade';

const base = { ehEmpresa: false, inadimplente: false } as const;

describe('prioridade na fila', () => {
  it('CNPJ em vendas vai para o topo', () => {
    expect(calcularPrioridade({ ...base, ehEmpresa: true, canal: 'vendas' })).toBe(PRIORIDADE_MAXIMA);
  });

  it('CNPJ em suporte vai para o topo', () => {
    expect(calcularPrioridade({ ...base, ehEmpresa: true, canal: 'suporte' })).toBe(PRIORIDADE_MAXIMA);
  });

  it('CPF em vendas nao vai para o topo', () => {
    expect(calcularPrioridade({ ...base, canal: 'vendas' })).toBeGreaterThan(PRIORIDADE_MAXIMA);
  });

  it('CPF em suporte nao vai para o topo', () => {
    expect(calcularPrioridade({ ...base, canal: 'suporte' })).toBe(PRIORIDADE_PADRAO);
  });

  it('CNPJ fora de vendas e suporte fica em 2, nao em 1', () => {
    expect(calcularPrioridade({ ...base, ehEmpresa: true, canal: 'financeiro' })).toBe(2);
    expect(calcularPrioridade({ ...base, ehEmpresa: true, canal: 'sac' })).toBe(2);
  });

  it('cancelamento de CPF sobe para 2', () => {
    expect(calcularPrioridade({ ...base, canal: 'cancelamento' })).toBe(2);
  });

  it('inadimplente no financeiro sobe para 2', () => {
    expect(calcularPrioridade({ ...base, canal: 'financeiro', inadimplente: true })).toBe(2);
  });

  it('adimplente no financeiro fica no padrao', () => {
    expect(calcularPrioridade({ ...base, canal: 'financeiro' })).toBe(PRIORIDADE_PADRAO);
  });

  it('SAC de CPF desce para 4', () => {
    expect(calcularPrioridade({ ...base, canal: 'sac' })).toBe(4);
  });

  it('toda combinacao cai entre 1 e 5', () => {
    const canais = ['vendas', 'indicacoes', 'suporte', 'financeiro', 'sac', 'cancelamento'] as const;
    for (const canal of canais) {
      for (const ehEmpresa of [true, false]) {
        for (const inadimplente of [true, false]) {
          const p = calcularPrioridade({ canal, ehEmpresa, inadimplente });
          expect(p, `${canal}/${ehEmpresa}/${inadimplente}`).toBeGreaterThanOrEqual(1);
          expect(p).toBeLessThanOrEqual(5);
        }
      }
    }
  });
});

describe('SLA da primeira resposta', () => {
  it('CNPJ tem prazo menor que CPF', () => {
    const m = { cnpj: 5, padrao: 60 };
    expect(calcularSla({ ...base, ehEmpresa: true, canal: 'suporte' }, m)).toBe(5);
    expect(calcularSla({ ...base, canal: 'suporte' }, m)).toBe(60);
  });
});
