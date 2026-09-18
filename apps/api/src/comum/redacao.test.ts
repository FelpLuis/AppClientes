import { describe, expect, it } from 'vitest';
import { MARCA, redigir, redigirTexto } from './redacao';

describe('redacao de log', () => {
  it('apaga campo com nome proibido', () => {
    expect(redigir({ cpf: '52998224725', nome: 'Ana' })).toEqual({ cpf: MARCA, nome: 'Ana' });
  });

  it('apaga em objeto aninhado', () => {
    expect(redigir({ corpo: { wifiPassword: 'segredo123' } })).toEqual({
      corpo: { wifiPassword: MARCA },
    });
  });

  it('apaga documento solto dentro de texto', () => {
    // O caso que a lista de campos nao pega: alguem concatenou o CPF na mensagem.
    expect(redigirTexto('cliente 529.982.247-25 pediu reboot')).toBe(`cliente ${MARCA} pediu reboot`);
  });

  it('apaga CNPJ dentro de texto', () => {
    expect(redigirTexto('parceiro 11.222.333/0001-81')).toBe(`parceiro ${MARCA}`);
  });

  it('nao mostra conteudo de Buffer', () => {
    expect(redigir({ docEnc: Buffer.alloc(48) })).toEqual({ docEnc: MARCA });
  });

  it('nao entra em recursao infinita', () => {
    const ciclico: Record<string, unknown> = { nome: 'x' };
    ciclico.eu = ciclico;
    expect(() => redigir(ciclico)).not.toThrow();
  });

  it('preserva o que nao e sensivel', () => {
    expect(redigir({ protocolo: '20260918-000123', status: 'aberto' })).toEqual({
      protocolo: '20260918-000123',
      status: 'aberto',
    });
  });
});
