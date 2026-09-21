import { beforeAll, describe, expect, it } from 'vitest';
import { usarKeyProvider } from '@updown/db';
import {
  gerarCodigoDeCupom,
  gerarNonce,
  hashDoCodigo,
  normalizarCodigo,
} from './codigo-de-cupom';

const OFERTA = '01930000-0000-7000-8000-000000000001';
const CLIENTE = '01930000-0000-7000-8000-0000000000aa';
const OUTRO = '01930000-0000-7000-8000-0000000000bb';

beforeAll(() => {
  // Chave fixa: o teste precisa do mesmo código a cada execução.
  const chave = Buffer.alloc(32, 7);
  usarKeyProvider({ chaveDeCifra: () => chave, pepper: () => chave });
});

describe('código do cupom', () => {
  it('sai no formato que a pessoa digita no balcão', () => {
    const codigo = gerarCodigoDeCupom(OFERTA, CLIENTE, 'abc123');
    expect(codigo).toMatch(/^UPD-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{2}$/);
  });

  it('não usa as letras que se confundem com número', () => {
    for (let i = 0; i < 200; i += 1) {
      const codigo = gerarCodigoDeCupom(OFERTA, CLIENTE, gerarNonce());
      expect(codigo.slice(4)).not.toMatch(/[ILOU]/);
    }
  });

  it('é determinístico para a mesma tripla', () => {
    expect(gerarCodigoDeCupom(OFERTA, CLIENTE, 'n1')).toBe(
      gerarCodigoDeCupom(OFERTA, CLIENTE, 'n1'),
    );
  });

  it('muda quando o cliente muda — o código de um não serve ao outro', () => {
    expect(gerarCodigoDeCupom(OFERTA, CLIENTE, 'n1')).not.toBe(
      gerarCodigoDeCupom(OFERTA, OUTRO, 'n1'),
    );
  });

  it('muda quando o nonce muda — dois cupons da mesma oferta não saem iguais', () => {
    expect(gerarCodigoDeCupom(OFERTA, CLIENTE, 'n1')).not.toBe(
      gerarCodigoDeCupom(OFERTA, CLIENTE, 'n2'),
    );
  });

  it('não repete em mil emissões', () => {
    const vistos = new Set<string>();
    for (let i = 0; i < 1000; i += 1) vistos.add(gerarCodigoDeCupom(OFERTA, CLIENTE, gerarNonce()));
    expect(vistos.size).toBe(1000);
  });
});

describe('normalização do que o balconista digita', () => {
  // Dentro do teste, e não no corpo do describe: o corpo roda na coleta, antes do
  // beforeAll que instala a chave fixa.
  const emitido = () => {
    const codigo = gerarCodigoDeCupom(OFERTA, CLIENTE, 'n1');
    return { codigo, cru: codigo.replace(/^UPD-/, '').replace(/-/g, '') };
  };

  it('aceita minúscula, sem hífen e sem prefixo', () => {
    const { codigo, cru } = emitido();
    expect(normalizarCodigo(cru.toLowerCase())).toBe(codigo);
  });

  it('aceita espaço no meio', () => {
    const { codigo, cru } = emitido();
    expect(normalizarCodigo(`${cru.slice(0, 4)} ${cru.slice(4)}`)).toBe(codigo);
  });

  it('recusa comprimento errado em vez de completar por conta própria', () => {
    const { cru } = emitido();
    expect(normalizarCodigo(cru.slice(0, 8))).toBeNull();
    expect(normalizarCodigo(`${cru}99`)).toBeNull();
  });

  it('recusa texto vazio', () => {
    expect(normalizarCodigo('')).toBeNull();
    expect(normalizarCodigo('UPD---')).toBeNull();
  });
});

describe('o que vai para o banco', () => {
  it('é hash, e o código não sai de volta dele', () => {
    const codigo = gerarCodigoDeCupom(OFERTA, CLIENTE, 'n1');
    const hash = hashDoCodigo(codigo);
    expect(hash).toHaveLength(32);
    expect(hash.toString('hex')).not.toContain(Buffer.from(codigo, 'utf8').toString('hex'));
  });

  it('o mesmo código dá sempre o mesmo hash — é assim que a baixa encontra o cupom', () => {
    const codigo = gerarCodigoDeCupom(OFERTA, CLIENTE, 'n1');
    expect(hashDoCodigo(codigo).equals(hashDoCodigo(codigo))).toBe(true);
  });
});
