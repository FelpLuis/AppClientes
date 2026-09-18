import { describe, expect, it } from 'vitest';
import { cnpjValido, cpfValido, documentoValido, gerarCnpj, gerarCpf, prngComSemente } from './documentos';

describe('geracao de documentos sinteticos', () => {
  it('todo CPF gerado passa no digito verificador', () => {
    const sortear = prngComSemente(1);
    for (let i = 0; i < 500; i += 1) {
      const cpf = gerarCpf(sortear);
      expect(cpf).toHaveLength(11);
      expect(cpfValido(cpf), `CPF invalido gerado: ${cpf}`).toBe(true);
    }
  });

  it('todo CNPJ gerado passa no digito verificador', () => {
    const sortear = prngComSemente(2);
    for (let i = 0; i < 500; i += 1) {
      const cnpj = gerarCnpj(sortear);
      expect(cnpj).toHaveLength(14);
      expect(cnpjValido(cnpj), `CNPJ invalido gerado: ${cnpj}`).toBe(true);
    }
  });

  it('recusa sequencia repetida', () => {
    expect(cpfValido('11111111111')).toBe(false);
    expect(cnpjValido('11111111111111')).toBe(false);
  });

  it('recusa documento com digito trocado', () => {
    const sortear = prngComSemente(3);
    const cpf = gerarCpf(sortear);
    const adulterado = cpf.slice(0, 10) + String((Number(cpf[10]) + 1) % 10);
    expect(cpfValido(adulterado)).toBe(false);
  });

  it('documentoValido aceita os dois tamanhos e recusa o resto', () => {
    const sortear = prngComSemente(4);
    expect(documentoValido(gerarCpf(sortear))).toBe(true);
    expect(documentoValido(gerarCnpj(sortear))).toBe(true);
    expect(documentoValido('123')).toBe(false);
  });
});

describe('prng com semente', () => {
  it('mesma semente, mesma sequencia', () => {
    // O seed precisa ser reproduzivel: sem isso o roteiro de demonstracao quebra
    // a cada rodada e nenhum defeito e reproduzivel.
    const a = Array.from({ length: 10 }, prngComSemente(42));
    const b = Array.from({ length: 10 }, prngComSemente(42));
    expect(a).toEqual(b);
  });

  it('sementes diferentes, sequencias diferentes', () => {
    const a = Array.from({ length: 10 }, prngComSemente(42));
    const b = Array.from({ length: 10 }, prngComSemente(43));
    expect(a).not.toEqual(b);
  });
});
