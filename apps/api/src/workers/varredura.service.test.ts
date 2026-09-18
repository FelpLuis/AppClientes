import { describe, expect, it } from 'vitest';
import { VarreduraService } from './varredura.service';

const servico = new VarreduraService();

describe('varredura de midia (mock desta versao)', () => {
  it('recusa o arquivo de teste EICAR', async () => {
    // EICAR e o padrao da industria para conferir que o caminho de recusa funciona,
    // sem precisar de um arquivo realmente malicioso no repositorio.
    const eicar = Buffer.from(
      'X5O!P%@AP[4' + String.fromCharCode(92) + 'PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*',
    );
    await expect(servico.varrer(eicar)).resolves.toEqual({
      limpo: false,
      ameaca: 'EICAR-Test-File',
    });
  });

  it('recusa executavel do Windows', async () => {
    const mz = Buffer.concat([Buffer.from([0x4d, 0x5a]), Buffer.alloc(64)]);
    await expect(servico.varrer(mz)).resolves.toMatchObject({ limpo: false });
  });

  it('recusa binario de Linux', async () => {
    const elf = Buffer.concat([Buffer.from([0x7f, 0x45, 0x4c, 0x46]), Buffer.alloc(64)]);
    await expect(servico.varrer(elf)).resolves.toMatchObject({ limpo: false });
  });

  it('aceita uma imagem comum', async () => {
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.alloc(64),
    ]);
    await expect(servico.varrer(png)).resolves.toEqual({ limpo: true });
  });
});
