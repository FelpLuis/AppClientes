import { describe, expect, it } from 'vitest';
import { RedeDaUpdown } from './rede-da-updown';

describe('RedeDaUpdown', () => {
  const rede = new RedeDaUpdown(['190.111.108.0/22', '100.64.0.0/10', '2804:abcd::/32']);

  it('reconhece endereço público, CGNAT e IPv6 dentro das faixas', () => {
    expect(rede.contem('190.111.110.20')).toBe(true);
    expect(rede.contem('100.70.1.2')).toBe(true);
    expect(rede.contem('2804:abcd:1::5')).toBe(true);
  });

  it('entende o IPv4 que o Express entrega como IPv6 mapeado', () => {
    expect(rede.contem('::ffff:190.111.111.6')).toBe(true);
  });

  it('endereço de fora, vazio ou lixo não é a rede da UpDown', () => {
    expect(rede.contem('177.10.20.30')).toBe(false);
    expect(rede.contem(undefined)).toBe(false);
    expect(rede.contem('não-é-ip')).toBe(false);
  });

  it('sem faixa configurada responde "não sei", nunca "não é a nossa"', () => {
    // O cliente em casa leria "você está no Wi-Fi de outra rede" — e ligaria para o
    // suporte por um defeito que não existe.
    expect(new RedeDaUpdown([]).contem('190.111.110.20')).toBeNull();
  });

  it.each(['190.111.108.0', '190.111.108.0/33', 'abc/22', '190.111.108.0/x'])('recusa a faixa "%s"', (cidr) => {
    expect(() => new RedeDaUpdown([cidr])).toThrow(/faixa inválida/);
  });
});
