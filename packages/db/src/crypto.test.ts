import { beforeAll, describe, expect, it } from 'vitest';
import {
  decryptField,
  encryptField,
  hashDoc,
  hashIguais,
  hmacComPepper,
  mascararDoc,
  normalizarDoc,
  usarKeyProvider,
  type KeyProvider,
} from './crypto';

class ChaveFixa implements KeyProvider {
  constructor(
    private readonly c: Buffer,
    private readonly p: Buffer,
  ) {}
  chaveDeCifra(): Buffer {
    return this.c;
  }
  pepper(): Buffer {
    return this.p;
  }
}

const CHAVE = Buffer.alloc(32, 7);
const PEPPER = Buffer.alloc(32, 9);
const OUTRO_PEPPER = Buffer.alloc(32, 11);

beforeAll(() => usarKeyProvider(new ChaveFixa(CHAVE, PEPPER)));

describe('cifra de campo', () => {
  it('ida e volta preserva o valor', () => {
    const doc = '52998224725';
    expect(decryptField(encryptField(doc))).toBe(doc);
  });

  it('preserva acento e caractere fora do ASCII', () => {
    const v = 'Rua Sao Joao, 42 - Jardim Aracao';
    expect(decryptField(encryptField(v))).toBe(v);
  });

  it('cifra o mesmo valor em bytes diferentes a cada vez', () => {
    // IV aleatorio: sem isso da para inferir "estes dois clientes tem o mesmo telefone".
    const a = encryptField('48991234567');
    const b = encryptField('48991234567');
    expect(a.equals(b)).toBe(false);
    expect(decryptField(a)).toBe(decryptField(b));
  });

  it('recusa envelope adulterado', () => {
    const envelope = encryptField('52998224725');
    envelope[envelope.length - 1] ^= 0xff;
    expect(() => decryptField(envelope)).toThrow();
  });

  it('recusa envelope truncado', () => {
    expect(() => decryptField(Buffer.alloc(10))).toThrow(/truncado/);
  });

  it('recusa chave de tamanho errado', () => {
    usarKeyProvider(new ChaveFixa(Buffer.alloc(16), PEPPER));
    expect(() => encryptField('x')).toThrow();
    usarKeyProvider(new ChaveFixa(CHAVE, PEPPER));
  });
});

describe('hash de documento', () => {
  it('documentos iguais geram o mesmo hash', () => {
    // E o que permite WHERE doc_hash = $1 sem decifrar a tabela inteira.
    expect(hashDoc('52998224725').equals(hashDoc('52998224725'))).toBe(true);
  });

  it('ignora formatacao', () => {
    expect(hashDoc('529.982.247-25').equals(hashDoc('52998224725'))).toBe(true);
  });

  it('documentos diferentes geram hashes diferentes', () => {
    expect(hashDoc('52998224725').equals(hashDoc('11144477735'))).toBe(false);
  });

  it('pepper diferente muda o hash', () => {
    const comPepperA = hashDoc('52998224725');
    usarKeyProvider(new ChaveFixa(CHAVE, OUTRO_PEPPER));
    const comPepperB = hashDoc('52998224725');
    usarKeyProvider(new ChaveFixa(CHAVE, PEPPER));
    expect(comPepperA.equals(comPepperB)).toBe(false);
  });

  it('recusa documento com tamanho invalido', () => {
    expect(() => hashDoc('123')).toThrow(/11 \(CPF\) ou 14 \(CNPJ\)/);
  });

  it('hashIguais compara sem vazar tempo', () => {
    expect(hashIguais(hashDoc('52998224725'), hashDoc('52998224725'))).toBe(true);
    expect(hashIguais(hashDoc('52998224725'), hashDoc('11144477735'))).toBe(false);
  });

  it('hmacComPepper separa dominios', () => {
    expect(hmacComPepper('ABC123', 'cupom').equals(hmacComPepper('ABC123', 'aparelho'))).toBe(false);
  });
});

describe('mascara e normalizacao', () => {
  it('mascara CPF deixando so o miolo', () => {
    expect(mascararDoc('529.982.247-25')).toBe('***.982.247-**');
  });

  it('mascara CNPJ', () => {
    expect(mascararDoc('11222333000181')).toBe('**.222.333/0001-**');
  });

  it('normaliza tirando pontuacao', () => {
    expect(normalizarDoc('529.982.247-25')).toBe('52998224725');
  });
});
