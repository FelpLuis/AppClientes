import { describe, expect, it } from 'vitest';
import {
  atendeCanal,
  permissaoConhecida,
  atendeTodosOsCanais,
  canaisDoPapel,
  escopoDeCanais,
  permite,
  podeAdministrarContas,
} from './permissoes';

describe('casamento de permissao', () => {
  it('o coringa do administrador abre tudo', () => {
    expect(permite(['*'], 'doc.reveal')).toBe(true);
    expect(permite(['*'], 'qualquer.coisa')).toBe(true);
  });

  it('permissao exata abre so ela', () => {
    expect(permite(['ticket.read'], 'ticket.read')).toBe(true);
    expect(permite(['ticket.read'], 'ticket.reply')).toBe(false);
  });

  it('o prefixo com ponto-estrela cobre a familia', () => {
    expect(permite(['ticket.*'], 'ticket.reply')).toBe(true);
    expect(permite(['raffle.*'], 'raffle.draw')).toBe(true);
    expect(permite(['ticket.*'], 'doc.reveal')).toBe(false);
  });

  it('prefixo nao vaza para familia de nome parecido', () => {
    // `staff.*` nao pode abrir `staffing.write` — o corte e no ponto, nao no texto.
    expect(permite(['staff.*'], 'staffing.write')).toBe(false);
  });

  it('lista vazia nao abre nada', () => {
    expect(permite([], 'ticket.read')).toBe(false);
  });

  describe('quem administra contas', () => {
    it('o admin e o papel com staff.write ou staff.*', () => {
      expect(podeAdministrarContas(['*'])).toBe(true);
      expect(podeAdministrarContas(['staff.write'])).toBe(true);
      expect(podeAdministrarContas(['staff.*'])).toBe(true);
    });

    it('so LER a lista nao e administrar', () => {
      // O supervisor tem `staff.read` desde o seed da sessao 4: ele ve a lista e nao
      // mexe. Se isto virar `true`, suspender o ultimo admin passa a ser permitido
      // porque "sobrou um supervisor" — que nao consegue desfazer nada.
      expect(podeAdministrarContas(['ticket.*', 'staff.read', 'audit.read'])).toBe(false);
    });
  });
});

describe('departamento do atendente', () => {
  const TODOS = ['vendas', 'indicacoes', 'suporte', 'financeiro', 'sac', 'cancelamento'] as const;

  it('o coringa atende todo departamento', () => {
    expect(atendeCanal(['*'], 'financeiro')).toBe(true);
    expect(atendeTodosOsCanais(['*'])).toBe(true);
    expect(canaisDoPapel(['*'], TODOS)).toEqual([...TODOS]);
    expect(escopoDeCanais(['*'], TODOS)).toBeNull();
  });

  it('o papel atende so o que esta na lista', () => {
    expect(atendeCanal(['suporte'], 'suporte')).toBe(true);
    expect(atendeCanal(['suporte'], 'financeiro')).toBe(false);
    expect(canaisDoPapel(['vendas', 'indicacoes'], TODOS)).toEqual(['vendas', 'indicacoes']);
  });

  it('lista vazia nao atende nada — e isso NAO e o mesmo que atender tudo', () => {
    // Se esta asserção virar `true` algum dia, o token emitido antes do departamento
    // existir volta a abrir a fila inteira, que e exatamente o acesso que a 016 fecha.
    expect(atendeCanal([], 'suporte')).toBe(false);
    expect(escopoDeCanais([], TODOS)).toEqual([]);
    expect(escopoDeCanais([], TODOS)).not.toBeNull();
  });

  it('departamento que nao existe no vocabulario nao inventa canal', () => {
    // `suportte` no banco vira lista vazia aqui, e fila vazia na tela — nunca um
    // `WHERE channel IN ('suportte')` que o Postgres aceita e ninguem confere.
    expect(canaisDoPapel(['suportte'], TODOS)).toEqual([]);
  });

  it('o escopo preserva a ordem do vocabulario, nao a do banco', () => {
    // A tela monta os filtros a partir desta lista: papel gravado como
    // {financeiro,vendas} nao pode trocar a ordem dos botoes do console.
    expect(canaisDoPapel(['financeiro', 'vendas'], TODOS)).toEqual(['vendas', 'financeiro']);
  });
});

describe('catalogo de permissoes', () => {
  it('toda permissao exigida pela API esta no catalogo', () => {
    // Lista de `@ExigePermissao(...)` em apps/api. Permissao exigida fora do catalogo
    // nao pode ser dada a papel nenhum pela tela — so ao `*`.
    for (const p of [
      'campaign.write', 'club.write', 'content.write', 'doc.reveal', 'raffle.operate', 'raffle.read',
      'raffle.write', 'referral.convert', 'referral.write', 'staff.read', 'staff.write',
      'ticket.read',
    ]) {
      expect(permissaoConhecida(p), p).toBe(true);
    }
  });

  it('aceita coringa geral e de prefixo existente; recusa o resto', () => {
    expect(permissaoConhecida('*')).toBe(true);
    expect(permissaoConhecida('raffle.*')).toBe(true);
    expect(permissaoConhecida('financas.*')).toBe(false);
    expect(permissaoConhecida('doc.revela')).toBe(false);
    expect(permissaoConhecida('')).toBe(false);
  });
});
