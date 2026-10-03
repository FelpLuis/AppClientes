import { describe, expect, it } from 'vitest';
import { redigirUrl } from '../comum/redacao';
import { cabecalhosSemCredencial, chaveConfere } from './chave';

const CHAVE = 'a'.repeat(64);

describe('chave da URL cadastrada no Opa!Suite', () => {
  it('aceita só a chave exata', () => {
    expect(chaveConfere(CHAVE, CHAVE)).toBe(true);
    expect(chaveConfere(CHAVE, CHAVE.slice(1))).toBe(false);
    expect(chaveConfere(CHAVE, CHAVE.toUpperCase())).toBe(false);
  });

  it('recusa quando a integração está desligada ou a chave não veio', () => {
    expect(chaveConfere('', '')).toBe(false);
    expect(chaveConfere(CHAVE, undefined)).toBe(false);
  });

  it('não deixa credencial nos cabeçalhos guardados', () => {
    const c = cabecalhosSemCredencial({
      authorization: 'Bearer x',
      Cookie: 's=1',
      'user-agent': 'Opa-Suite',
      ausente: undefined,
    });
    expect(c).toEqual({ authorization: '[omitido]', Cookie: '[omitido]', 'user-agent': 'Opa-Suite' });
  });

  it('tira a chave da URL que vai para o log', () => {
    expect(redigirUrl(`/integracoes/opa/mensagens/${CHAVE}?x=1`)).toBe(
      '/integracoes/opa/mensagens/[redigido]?x=1',
    );
    expect(redigirUrl('/tickets/queue')).toBe('/tickets/queue');
  });
});
