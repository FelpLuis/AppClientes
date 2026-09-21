import { describe, expect, it } from 'vitest';
import {
  avaliarIndicacao,
  podeRecompensar,
  situacaoEmTexto,
  type PedidoDeIndicacao,
} from './politica-antifraude';

const limites = { maximoPorPeriodo: 10 };
const h = (s: string) => Buffer.from(s.padEnd(32, '.'), 'utf8');

const base: PedidoDeIndicacao = {
  docHashIndicado: h('indicado'),
  docHashIndicador: h('indicador'),
  enderecoHashIndicado: h('rua-b-200'),
  enderecosDoIndicador: [h('rua-a-100')],
  aparelhoIndicado: h('celular-2'),
  aparelhosDoIndicador: [h('celular-1')],
  indicadoJaECliente: false,
  jaIndicadoPorAlguem: false,
  feitasNoPeriodo: 0,
};

describe('antifraude da indicação', () => {
  it('indicação legítima passa', () => {
    expect(avaliarIndicacao(base, limites)).toEqual({ pode: true, restantesNoPeriodo: 10 });
  });

  it('bloqueia autoindicação pelo documento', () => {
    const r = avaliarIndicacao({ ...base, docHashIndicado: h('indicador') }, limites);
    expect(r).toMatchObject({ pode: false, motivo: 'autoindicacao_documento' });
  });

  it('bloqueia autoindicação pelo endereço', () => {
    const r = avaliarIndicacao({ ...base, enderecoHashIndicado: h('rua-a-100') }, limites);
    expect(r).toMatchObject({ pode: false, motivo: 'autoindicacao_endereco' });
  });

  it('bloqueia autoindicação pelo aparelho', () => {
    const r = avaliarIndicacao({ ...base, aparelhoIndicado: h('celular-1') }, limites);
    expect(r).toMatchObject({ pode: false, motivo: 'autoindicacao_aparelho' });
  });

  it('bloqueia indicar quem já é cliente', () => {
    const r = avaliarIndicacao({ ...base, indicadoJaECliente: true }, limites);
    expect(r).toMatchObject({ pode: false, motivo: 'ja_e_cliente' });
  });

  it('bloqueia quem já foi indicado por outro assinante', () => {
    const r = avaliarIndicacao({ ...base, jaIndicadoPorAlguem: true }, limites);
    expect(r).toMatchObject({ pode: false, motivo: 'ja_indicado' });
  });

  it('bloqueia acima do limite do período', () => {
    const r = avaliarIndicacao({ ...base, feitasNoPeriodo: 10 }, limites);
    expect(r).toMatchObject({ pode: false, motivo: 'limite_no_periodo', restantesNoPeriodo: 0 });
  });

  it('endereço e aparelho ausentes não bloqueiam — só o que foi informado é comparado', () => {
    const r = avaliarIndicacao(
      { ...base, enderecoHashIndicado: null, aparelhoIndicado: null },
      limites,
    );
    expect(r.pode).toBe(true);
  });

  it('o motivo específico vence o limite estourado', () => {
    // Quem tentou se autoindicar depois do limite precisa ouvir o motivo real; dizer
    // "acabaram suas indicações" o faria tentar de novo no mês seguinte.
    const r = avaliarIndicacao(
      { ...base, docHashIndicado: h('indicador'), feitasNoPeriodo: 99 },
      limites,
    );
    expect(r).toMatchObject({ pode: false, motivo: 'autoindicacao_documento' });
  });

  it('mostra quantas ainda cabem no período', () => {
    expect(avaliarIndicacao({ ...base, feitasNoPeriodo: 7 }, limites)).toMatchObject({
      pode: true,
      restantesNoPeriodo: 3,
    });
  });
});

describe('recompensa', () => {
  it('exige contrato ativo E primeira fatura paga', () => {
    expect(
      podeRecompensar({ contratoAtivo: true, primeiraFaturaPaga: true, jaRecompensada: false }),
    ).toMatchObject({ pode: true });
  });

  it('contrato ativo sem fatura paga não credita — é a indicação circular', () => {
    const r = podeRecompensar({
      contratoAtivo: true,
      primeiraFaturaPaga: false,
      jaRecompensada: false,
    });
    expect(r.pode).toBe(false);
    expect(r.motivo).toContain('primeira fatura');
  });

  it('fatura paga com contrato inativo também não credita', () => {
    expect(
      podeRecompensar({ contratoAtivo: false, primeiraFaturaPaga: true, jaRecompensada: false }),
    ).toMatchObject({ pode: false });
  });

  it('não credita duas vezes', () => {
    const r = podeRecompensar({
      contratoAtivo: true,
      primeiraFaturaPaga: true,
      jaRecompensada: true,
    });
    expect(r.pode).toBe(false);
    expect(r.motivo).toContain('já foi creditada');
  });
});

describe('texto da situação', () => {
  it('diz o que falta em cada etapa', () => {
    expect(situacaoEmTexto('enviado', 'pendente', 5000)).toContain('aguardando cadastro');
    expect(situacaoEmTexto('cadastrado', 'pendente', 5000)).toContain('contrato ativar');
    expect(situacaoEmTexto('convertido', 'pendente', 5000)).toContain('primeira fatura');
    expect(situacaoEmTexto('convertido', 'aprovado', 5000)).toContain('R$ 50,00');
    expect(situacaoEmTexto('convertido', 'creditado', 5000)).toContain('creditados');
  });
});
