import { describe, expect, it } from 'vitest';
import { conexaoDoAparelho, diagnosticoDoAparelho } from './velocidade';

const completo = {
  medidoEm: '2026-10-01T12:30:00.000-03:00',
  conexao: 'wifi',
  redeWifi: 'CASA_DO_JOAO_5G',
  operadora: null,
  naRedeDaUpdown: true,
  localizacao: { latitude: -7.2307, longitude: -35.8817, precisaoMetros: 14.5 },
  velocidade: { downloadMbps: 312.4, uploadMbps: 151.9, pingMs: 6, jitterMs: 1, servidor: 'app.updown.com.br' },
  avisos: [],
};

describe('diagnosticoDoAparelho', () => {
  it('aceita o diagnóstico completo de quem está no Wi-Fi', () => {
    expect(diagnosticoDoAparelho.safeParse(completo).success).toBe(true);
  });

  it('aceita o do 4G sem localização, com o motivo', () => {
    const r = diagnosticoDoAparelho.safeParse({
      ...completo,
      conexao: 'movel',
      redeWifi: null,
      operadora: 'TIM',
      naRedeDaUpdown: null,
      localizacao: null,
      avisos: ['localizacao_negada'],
    });
    expect(r.success).toBe(true);
  });

  it('aceita aviso que esta versão ainda não conhece', () => {
    expect(diagnosticoDoAparelho.safeParse({ ...completo, avisos: ['algo_novo'] }).success).toBe(true);
  });

  it('recusa coordenada fora do planeta', () => {
    const r = diagnosticoDoAparelho.safeParse({
      ...completo,
      localizacao: { latitude: 123, longitude: 0, precisaoMetros: 5 },
    });
    expect(r.success).toBe(false);
  });

  it('recusa tipo de conexão desconhecido', () => {
    expect(diagnosticoDoAparelho.safeParse({ ...completo, conexao: 'satelite' }).success).toBe(false);
  });
});

describe('conexaoDoAparelho', () => {
  it('aceita avisos null, como o app manda quando não há aviso', () => {
    const corpo = { medidoEm: '2026-12-07T17:01:51.172947Z', conexao: 'movel', redeWifi: null, operadora: 'TIM', velocidade: null, avisos: null };
    expect(conexaoDoAparelho.safeParse(corpo).success).toBe(true);
  });
});
