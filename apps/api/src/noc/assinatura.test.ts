import { describe, expect, it } from 'vitest';
import { assinar, conferir, JANELA_SEGUNDOS } from './assinatura';

const SEGREDO = 'segredo-de-teste-com-mais-de-32-caracteres';
const AGORA = 1_790_000_000;
const CORPO = Buffer.from('{"evento":"teste"}');

describe('assinatura das chamadas com o NOC', () => {
  it('bate com o vetor fixo que o NOC também confere (src/worker.js)', () => {
    // Se este número mudar, o NOC para de aceitar o app, e vice-versa.
    expect(assinar(SEGREDO, AGORA, CORPO)).toBe(
      'sha256=5f2e7b8f82c0400e33387644c56761ce147435741e9dced7d46ef4ca121b9d09',
    );
  });

  it('aceita a assinatura certa dentro da janela', () => {
    const a = assinar(SEGREDO, AGORA, CORPO);
    expect(conferir(SEGREDO, String(AGORA), a, CORPO, AGORA + 10)).toBe('ok');
  });

  it('recusa corpo trocado', () => {
    const a = assinar(SEGREDO, AGORA, CORPO);
    expect(conferir(SEGREDO, String(AGORA), a, Buffer.from('{"evento":"outro"}'), AGORA)).toBe('invalida');
  });

  it('recusa segredo errado', () => {
    const a = assinar('outro-segredo-de-teste-com-mais-de-32-carac', AGORA, CORPO);
    expect(conferir(SEGREDO, String(AGORA), a, CORPO, AGORA)).toBe('invalida');
  });

  it('recusa chamada velha: repetir um "encerrar" capturado não funciona depois da janela', () => {
    const a = assinar(SEGREDO, AGORA, CORPO);
    expect(conferir(SEGREDO, String(AGORA), a, CORPO, AGORA + JANELA_SEGUNDOS + 1)).toBe('fora_da_janela');
  });

  it('recusa sem cabeçalho e com lixo no lugar da assinatura', () => {
    expect(conferir(SEGREDO, undefined, undefined, CORPO, AGORA)).toBe('sem_assinatura');
    expect(conferir(SEGREDO, String(AGORA), 'sha256=abc', CORPO, AGORA)).toBe('invalida');
    expect(conferir(SEGREDO, 'ontem', 'sha256=abc', CORPO, AGORA)).toBe('fora_da_janela');
  });
});
