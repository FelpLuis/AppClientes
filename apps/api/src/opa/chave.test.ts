import { describe, expect, it } from 'vitest';
import { redigirUrl } from '../comum/redacao';
import { chaveConfere } from './chave';

const CHAVE = 'a'.repeat(64);

describe('segredos que vêm do Opa!Suite', () => {
  it('aceita só o valor exato', () => {
    expect(chaveConfere(CHAVE, CHAVE)).toBe(true);
    expect(chaveConfere(CHAVE, CHAVE.slice(1))).toBe(false);
    expect(chaveConfere(CHAVE, CHAVE.toUpperCase())).toBe(false);
  });

  it('recusa quando a integração está desligada ou o valor não veio', () => {
    expect(chaveConfere('', '')).toBe(false);
    expect(chaveConfere(CHAVE, undefined)).toBe(false);
  });

  it('tira a chave da URL que vai para o log', () => {
    expect(redigirUrl(`/integracoes/opa/mensagens/${CHAVE}?x=1`)).toBe(
      '/integracoes/opa/mensagens/[redigido]?x=1',
    );
    expect(redigirUrl('/tickets/queue')).toBe('/tickets/queue');
  });
});
