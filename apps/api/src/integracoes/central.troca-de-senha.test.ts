import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { CentralRealNoIxc, senhaNoFormatoDoIxc } from './central.real';
import { FalhaDeIntegracao } from './portas';

/**
 * A troca da senha da Central é escrita no ERP de produção, e o PUT do IXC
 * **substitui o registro inteiro**. O IXC falso daqui faz o mesmo: o que o PUT manda
 * vira o cadastro, e campo que faltar some. Os testes seguram as duas coisas que
 * não podem acontecer: apagar cadastro e deixar o cliente sem nenhuma senha que entre.
 */

const md5 = (s: string) => createHash('md5').update(s).digest('hex');

type Registro = Record<string, string>;

const CADASTRO: Registro = {
  id: '4321',
  razao: 'Fulana de Tal',
  cnpj_cpf: '505.036.808-18',
  ativo: 'S',
  senha: 'antiga123',
  senha_hotsite_md5: 'N',
  // Campo que a interface do adaptador não declara: precisa sobreviver ao PUT.
  id_condominio: '77',
  obs: 'cliente desde 2019',
};

function montar(opcoes: {
  cadastro?: Registro;
  /** O que o IXC faz com o corpo do PUT. Padrão: grava como veio. */
  aoGravar?: (corpo: Registro, ixc: { cadastro: Registro }) => { ok: boolean; mensagem: string };
  releituraFalha?: boolean;
} = {}) {
  const ixc = { cadastro: { ...(opcoes.cadastro ?? CADASTRO) } };
  let leituras = 0;

  const http = {
    listar: vi.fn(async (c: { campo: string; valor: string }) => {
      leituras += 1;
      // A primeira leitura é a busca por documento; as seguintes, a releitura.
      if (opcoes.releituraFalha && leituras > 1) {
        throw new FalhaDeIntegracao('ixc', 'timeout', 'releitura');
      }
      const r = ixc.cadastro;
      const bate =
        c.campo === 'id' ? r.id === c.valor : r.cnpj_cpf!.replace(/\D/g, '') === c.valor.replace(/\D/g, '');
      return { registros: bate ? [{ ...r }] : [], total: bate ? 1 : 0 };
    }),
  };
  const acoes = {
    regravarCliente: vi.fn(async (_id: string, corpo: Record<string, unknown>) => {
      const c = corpo as Registro;
      if (opcoes.aoGravar) return opcoes.aoGravar(c, ixc);
      ixc.cadastro = { ...c };
      return { ok: true, mensagem: 'Registro atualizado com sucesso!' };
    }),
  };
  const central = new CentralRealNoIxc(http as never, acoes as never);
  return { central, ixc, acoes };
}

describe('troca da senha da Central no IXC', () => {
  it('troca, relê e confirma — e o PUT leva o cadastro inteiro', async () => {
    const { central, ixc, acoes } = montar();

    const r = await central.trocarSenha('50503680818', 'antiga123', 'Nova2026x');

    expect(r).toBe('trocada');
    expect(ixc.cadastro.senha).toBe('Nova2026x');
    // Nada além da senha mudou: sem isto, o PUT apagaria o que o corpo esquecesse.
    expect(ixc.cadastro).toEqual({ ...CADASTRO, senha: 'Nova2026x' });
    expect(acoes.regravarCliente).toHaveBeenCalledTimes(1);
    expect(acoes.regravarCliente).toHaveBeenCalledWith('4321', expect.objectContaining({ obs: 'cliente desde 2019' }));
  });

  it('senha atual errada não chega a gravar', async () => {
    const { central, ixc, acoes } = montar();

    expect(await central.trocarSenha('50503680818', 'errada', 'Nova2026x')).toBe('senha_atual_nao_confere');
    expect(acoes.regravarCliente).not.toHaveBeenCalled();
    expect(ixc.cadastro.senha).toBe('antiga123');
  });

  it('cliente inativo não troca', async () => {
    const { central, acoes } = montar({ cadastro: { ...CADASTRO, ativo: 'N' } });

    expect(await central.trocarSenha('50503680818', 'antiga123', 'Nova2026x')).toBe('senha_atual_nao_confere');
    expect(acoes.regravarCliente).not.toHaveBeenCalled();
  });

  it('cadastro em md5 recebe a senha nova em md5', async () => {
    const { central, ixc } = montar({
      cadastro: { ...CADASTRO, senha: md5('antiga123'), senha_hotsite_md5: 'S' },
    });

    expect(await central.trocarSenha('50503680818', 'antiga123', 'Nova2026x')).toBe('trocada');
    expect(ixc.cadastro.senha).toBe(md5('Nova2026x'));
  });

  it('IXC que grava outra coisa: a senha antiga volta e o cliente ouve que não trocou', async () => {
    // Simula o IXC cortando a senha num campo curto: não confere nem a nova nem a antiga.
    let gravacoes = 0;
    const { central, ixc, acoes } = montar({
      aoGravar: (corpo, base) => {
        gravacoes += 1;
        base.cadastro = { ...corpo, senha: gravacoes === 1 ? corpo.senha!.slice(0, 6) : corpo.senha! };
        return { ok: true, mensagem: 'ok' };
      },
    });

    await expect(central.trocarSenha('50503680818', 'antiga123', 'Nova2026x')).rejects.toBeInstanceOf(
      FalhaDeIntegracao,
    );
    expect(acoes.regravarCliente).toHaveBeenCalledTimes(2);
    expect(ixc.cadastro.senha).toBe('antiga123');
    expect(ixc.cadastro.obs).toBe('cliente desde 2019');
  });

  it('tempo esgotado no PUT com a senha gravada conta como trocada', async () => {
    const { central } = montar({
      aoGravar: (corpo, base) => {
        base.cadastro = { ...corpo };
        throw new FalhaDeIntegracao('ixc', 'timeout', 'put');
      },
    });

    expect(await central.trocarSenha('50503680818', 'antiga123', 'Nova2026x')).toBe('trocada');
  });

  it('tempo esgotado no PUT sem gravar vira falha, e a antiga continua valendo', async () => {
    const { central, ixc } = montar({
      aoGravar: () => {
        throw new FalhaDeIntegracao('ixc', 'timeout', 'put');
      },
    });

    await expect(central.trocarSenha('50503680818', 'antiga123', 'Nova2026x')).rejects.toMatchObject({
      tipo: 'timeout',
    });
    expect(ixc.cadastro.senha).toBe('antiga123');
  });

  it('sem releitura o resultado é incerto — nem "trocou" nem "não trocou"', async () => {
    const { central } = montar({ releituraFalha: true });

    expect(await central.trocarSenha('50503680818', 'antiga123', 'Nova2026x')).toBe('incerta');
  });

  it('recusa do IXC não relê nem restaura', async () => {
    const { central, acoes } = montar({
      aoGravar: () => ({ ok: false, mensagem: 'Campo razão obrigatório' }),
    });

    await expect(central.trocarSenha('50503680818', 'antiga123', 'Nova2026x')).rejects.toMatchObject({
      tipo: 'recusado',
    });
    expect(acoes.regravarCliente).toHaveBeenCalledTimes(1);
  });
});

describe('formato da senha gravada', () => {
  it('segue o formato da que está guardada', () => {
    expect(senhaNoFormatoDoIxc({ senha: 'texto' }, 'Nova2026x')).toBe('Nova2026x');
    expect(senhaNoFormatoDoIxc({ senha: 'x', senha_hotsite_md5: 'S' }, 'Nova2026x')).toBe(md5('Nova2026x'));
    expect(senhaNoFormatoDoIxc({ senha: md5('a') }, 'Nova2026x')).toBe(md5('Nova2026x'));
  });
});
