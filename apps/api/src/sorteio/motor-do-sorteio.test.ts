import { createHash, createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  conferirCommit,
  conferirSorteio,
  gerarSeed,
  hashDoCommit,
  mensagemDoSorteio,
  montarCsv,
  sha256Hex,
  sortear,
} from './motor-do-sorteio';

const SEED = 'a'.repeat(64);
const ENTROPIA = '12345';
const SNAPSHOT = sha256Hex('qualquer coisa');

describe('commit', () => {
  it('é o sha256 do seed, e não outra coisa', () => {
    expect(hashDoCommit(SEED)).toBe(createHash('sha256').update(SEED).digest('hex'));
  });

  it('o seed revelado confere com o commit publicado', () => {
    expect(conferirCommit(SEED, hashDoCommit(SEED))).toBe(true);
  });

  it('seed trocado depois do commit não confere — é o ponto do mecanismo', () => {
    expect(conferirCommit(gerarSeed(), hashDoCommit(SEED))).toBe(false);
  });

  it('commit malformado não explode, só não confere', () => {
    expect(conferirCommit(SEED, 'abc')).toBe(false);
  });
});

describe('snapshot', () => {
  it('sai ordenado por bilhete, não pela ordem em que chegou', () => {
    const csv = montarCsv([
      { numero: 3, contratoId: 'c3', origem: 'contrato' },
      { numero: 1, contratoId: 'c1', origem: 'contrato' },
      { numero: 2, contratoId: 'c2', origem: 'indicacao' },
    ]);
    expect(csv).toBe(
      'bilhete,contrato_id,origem\n1,c1,contrato\n2,c2,indicacao\n3,c3,contrato\n',
    );
  });

  it('a mesma lista em outra ordem dá o mesmo hash', () => {
    const a = montarCsv([
      { numero: 1, contratoId: 'c1', origem: 'contrato' },
      { numero: 2, contratoId: 'c2', origem: 'contrato' },
    ]);
    const b = montarCsv([
      { numero: 2, contratoId: 'c2', origem: 'contrato' },
      { numero: 1, contratoId: 'c1', origem: 'contrato' },
    ]);
    expect(sha256Hex(a)).toBe(sha256Hex(b));
  });

  it('usa só \\n — o hash precisa bater com sha256sum', () => {
    const csv = montarCsv([{ numero: 1, contratoId: 'c1', origem: 'contrato' }]);
    expect(csv).not.toContain('\r');
    expect(csv.endsWith('\n')).toBe(true);
  });

  it('um participante a mais muda o hash', () => {
    const base = [{ numero: 1, contratoId: 'c1', origem: 'contrato' }];
    const maior = [...base, { numero: 2, contratoId: 'c2', origem: 'contrato' }];
    expect(sha256Hex(montarCsv(base))).not.toBe(sha256Hex(montarCsv(maior)));
  });
});

describe('apuração', () => {
  it('a mensagem do HMAC é entropia|snapshot, sem espaço', () => {
    expect(mensagemDoSorteio(' 12345 ', SNAPSHOT)).toBe(`12345|${SNAPSHOT}`);
  });

  it('bate com o HMAC calculado à mão — é a conta que a página pública refaz', () => {
    const r = sortear({ seed: SEED, entropia: ENTROPIA, snapshotSha256: SNAPSHOT, n: 210 });
    const aMao = createHmac('sha256', SEED).update(`${ENTROPIA}|${SNAPSHOT}`).digest('hex');
    expect(r.hmacHex).toBe(aMao);
    expect(r.bilheteVencedor).toBe(Number(BigInt(`0x${aMao}`) % 210n) + 1);
  });

  it('é determinístico: as mesmas entradas dão sempre o mesmo bilhete', () => {
    const a = sortear({ seed: SEED, entropia: ENTROPIA, snapshotSha256: SNAPSHOT, n: 500 });
    const b = sortear({ seed: SEED, entropia: ENTROPIA, snapshotSha256: SNAPSHOT, n: 500 });
    expect(a).toEqual(b);
  });

  it('o bilhete começa em 1, nunca em 0', () => {
    for (let n = 1; n <= 50; n += 1) {
      const r = sortear({ seed: gerarSeed(), entropia: ENTROPIA, snapshotSha256: SNAPSHOT, n });
      expect(r.bilheteVencedor).toBeGreaterThanOrEqual(1);
      expect(r.bilheteVencedor).toBeLessThanOrEqual(n);
    }
  });

  it('trocar a entropia muda o vencedor — ninguém prevê antes da Loteria Federal', () => {
    const a = sortear({ seed: SEED, entropia: '11111', snapshotSha256: SNAPSHOT, n: 1000 });
    const b = sortear({ seed: SEED, entropia: '22222', snapshotSha256: SNAPSHOT, n: 1000 });
    expect(a.bilheteVencedor).not.toBe(b.bilheteVencedor);
  });

  it('trocar a lista de participantes muda o vencedor — o snapshot entra na conta', () => {
    const a = sortear({ seed: SEED, entropia: ENTROPIA, snapshotSha256: sha256Hex('lista A'), n: 1000 });
    const b = sortear({ seed: SEED, entropia: ENTROPIA, snapshotSha256: sha256Hex('lista B'), n: 1000 });
    expect(a.bilheteVencedor).not.toBe(b.bilheteVencedor);
  });

  it('o resto vai como decimal em string: 2^256 não cabe em number', () => {
    const r = sortear({ seed: SEED, entropia: ENTROPIA, snapshotSha256: SNAPSHOT, n: 210 });
    expect(typeof r.restoDecimal).toBe('string');
    expect(Number(r.restoDecimal) + 1).toBe(r.bilheteVencedor);
  });

  it('recusa sortear sem participante em vez de dividir por zero', () => {
    expect(() => sortear({ seed: SEED, entropia: ENTROPIA, snapshotSha256: SNAPSHOT, n: 0 })).toThrow(
      /participantes/,
    );
  });

  it('distribui razoavelmente entre os bilhetes', () => {
    // Não é teste de aleatoriedade estatística — é a checagem de que a conta não
    // gruda numa faixa por erro de tipo (o que aconteceria usando só 4 bytes).
    const caixas = new Array(10).fill(0);
    for (let i = 0; i < 2000; i += 1) {
      const r = sortear({ seed: gerarSeed(), entropia: ENTROPIA, snapshotSha256: SNAPSHOT, n: 10 });
      caixas[r.bilheteVencedor - 1] += 1;
    }
    for (const c of caixas) expect(c).toBeGreaterThan(100);
  });
});

describe('conferência pública', () => {
  const montarProva = (n: number) => {
    const seed = gerarSeed();
    const r = sortear({ seed, entropia: ENTROPIA, snapshotSha256: SNAPSHOT, n });
    return {
      seed,
      commitHash: hashDoCommit(seed),
      entropia: ENTROPIA,
      snapshotSha256: SNAPSHOT,
      n,
      bilheteVencedor: r.bilheteVencedor,
    };
  };

  it('uma prova honesta confere', () => {
    expect(conferirSorteio(montarProva(210))).toEqual({ confere: true, problemas: [] });
  });

  it('acusa seed trocado depois do commit', () => {
    const prova = { ...montarProva(210), seed: gerarSeed() };
    const r = conferirSorteio(prova);
    expect(r.confere).toBe(false);
    expect(r.problemas.join(' ')).toContain('commit publicado');
  });

  it('acusa vencedor editado na mão no banco', () => {
    const prova = montarProva(210);
    const r = conferirSorteio({ ...prova, bilheteVencedor: prova.bilheteVencedor + 1 });
    expect(r.confere).toBe(false);
    expect(r.problemas.join(' ')).toContain('Recalculado');
  });

  it('acusa lista de participantes trocada depois do sorteio', () => {
    const prova = montarProva(210);
    const r = conferirSorteio({ ...prova, snapshotSha256: sha256Hex('outra lista') });
    expect(r.confere).toBe(false);
  });
});
