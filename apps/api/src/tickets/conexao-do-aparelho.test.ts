import { describe, expect, it } from 'vitest';
import { deveEncaminharConexao } from './conexao-do-aparelho';

const agora = Date.parse('2026-10-01T12:00:00.000Z');
const wifi = {
  medidoEm: '2026-10-01T12:00:00.000Z',
  conexao: 'wifi' as const,
  redeWifi: 'CASA_5G',
  operadora: null,
  naRedeDaUpdown: true,
};
const ha = (s: number) => new Date(agora - s * 1000).toISOString();

describe('deveEncaminharConexao', () => {
  it('a primeira leitura vai ao NOC', () => {
    expect(deveEncaminharConexao(null, wifi, agora)).toBe(true);
  });

  it('a leitura seguinte, 20 s depois, vai ao NOC com a velocidade nova', () => {
    expect(deveEncaminharConexao({ ...wifi, medidoEm: ha(20), encaminhadaEm: ha(20) }, wifi, agora)).toBe(true);
  });

  it('a mesma conexão reenviada em menos de 15 s fica só no chamado', () => {
    expect(deveEncaminharConexao({ ...wifi, medidoEm: ha(5), encaminhadaEm: ha(5) }, wifi, agora)).toBe(false);
  });

  it('largar o Wi-Fi pelo 4G vai na hora', () => {
    const movel = { ...wifi, conexao: 'movel' as const, redeWifi: null, operadora: 'TIM', naRedeDaUpdown: null };
    expect(deveEncaminharConexao({ ...wifi, encaminhadaEm: ha(5) }, movel, agora)).toBe(true);
  });

  it('trocar de rede Wi-Fi também vai na hora', () => {
    expect(deveEncaminharConexao({ ...wifi, encaminhadaEm: ha(5) }, { ...wifi, redeWifi: 'VIZINHO' }, agora)).toBe(true);
  });
});
