import { describe, expect, it } from 'vitest';
import { detectarMime, mimeCompativel } from './magic-bytes';

const comCabecalho = (bytes: number[], recheio = 64) =>
  Buffer.concat([Buffer.from(bytes), Buffer.alloc(recheio)]);

describe('deteccao por magic bytes', () => {
  it('reconhece JPEG', () => {
    expect(detectarMime(comCabecalho([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
  });

  it('reconhece PNG', () => {
    expect(detectarMime(comCabecalho([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(
      'image/png',
    );
  });

  it('reconhece WebP mesmo com o tamanho variavel no meio', () => {
    // RIFF????WEBP — os 4 bytes de tamanho variam por arquivo e sao ignorados.
    const webp = comCabecalho([0x52, 0x49, 0x46, 0x46, 0x2a, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
    expect(detectarMime(webp)).toBe('image/webp');
  });

  it('reconhece MP4 pelo ftyp', () => {
    const mp4 = Buffer.concat([
      Buffer.from([0, 0, 0, 0x20]),
      Buffer.from('ftypisom', 'latin1'),
      Buffer.alloc(32),
    ]);
    expect(detectarMime(mp4)).toBe('video/mp4');
  });

  it('reconhece PDF', () => {
    expect(detectarMime(Buffer.from('%PDF-1.7 documento'))).toBe('application/pdf');
  });

  it('recusa executavel do Windows disfarcado de imagem', () => {
    // O caso que a validacao por extensao deixaria passar: arquivo chamado foto.jpg
    // que na verdade e um .exe.
    expect(detectarMime(comCabecalho([0x4d, 0x5a, 0x90, 0x00]))).toBeNull();
  });

  it('recusa ZIP disfarcado', () => {
    expect(detectarMime(comCabecalho([0x50, 0x4b, 0x03, 0x04]))).toBeNull();
  });

  it('recusa HTML com script', () => {
    expect(detectarMime(Buffer.from('<html><script>alert(1)</script>'))).toBeNull();
  });

  it('recusa arquivo vazio', () => {
    expect(detectarMime(Buffer.alloc(0))).toBeNull();
  });

  it('recusa arquivo curto demais para ter assinatura', () => {
    expect(detectarMime(Buffer.from([0xff]))).toBeNull();
  });
});

describe('compatibilidade entre declarado e detectado', () => {
  it('iguais sao compativeis', () => {
    expect(mimeCompativel('image/jpeg', 'image/jpeg')).toBe(true);
  });

  it('mesma familia de contêiner e compativel', () => {
    // audio/webm e video/webm sao o mesmo Matroska: a assinatura nao distingue.
    expect(mimeCompativel('video/webm', 'audio/webm')).toBe(true);
  });

  it('familias diferentes nao sao compativeis', () => {
    expect(mimeCompativel('image/png', 'image/jpeg')).toBe(false);
    expect(mimeCompativel('image/jpeg', 'application/pdf')).toBe(false);
  });
});
