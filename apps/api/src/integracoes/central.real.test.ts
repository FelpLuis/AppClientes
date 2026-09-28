import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { conferirSenhaDoIxc } from './central.real';

/**
 * A conferência da senha da Central é a linha que decide quem entra no app. Ela tem
 * teste próprio porque o formato do campo `senha` **varia entre bases do IXC**, e
 * cada variação errada é ou "ninguém entra" ou "entra quem não devia".
 */
const md5 = (s: string) => createHash('md5').update(s).digest('hex');
const sha1 = (s: string) => createHash('sha1').update(s).digest('hex');

describe('senha da Central do Assinante', () => {
  it('confere senha em texto puro, que e como este IXC guarda', () => {
    expect(conferirSenhaDoIxc({ senha: '123456789' }, '123456789')).toBe(true);
    expect(conferirSenhaDoIxc({ senha: '123456789' }, '123456788')).toBe(false);
  });

  it('diferencia maiuscula de minuscula na senha em texto puro', () => {
    // Se isto passar a valer `true`, metade do espaço de senha da base evaporou.
    expect(conferirSenhaDoIxc({ senha: 'Senha123' }, 'senha123')).toBe(false);
    expect(conferirSenhaDoIxc({ senha: 'Senha123' }, 'Senha123')).toBe(true);
  });

  it('usa md5 quando a bandeira do IXC diz que e md5', () => {
    const cliente = { senha: md5('minhaSenha'), senha_hotsite_md5: 'S' };
    expect(conferirSenhaDoIxc(cliente, 'minhaSenha')).toBe(true);
    expect(conferirSenhaDoIxc(cliente, 'outraSenha')).toBe(false);
  });

  it('reconhece md5 pela forma, mesmo sem a bandeira', () => {
    expect(conferirSenhaDoIxc({ senha: md5('abc123') }, 'abc123')).toBe(true);
  });

  it('reconhece sha1 pela forma', () => {
    expect(conferirSenhaDoIxc({ senha: sha1('abc123') }, 'abc123')).toBe(true);
    expect(conferirSenhaDoIxc({ senha: sha1('abc123') }, 'abc124')).toBe(false);
  });

  it('hash guardado em maiuscula continua conferindo', () => {
    expect(conferirSenhaDoIxc({ senha: md5('abc123').toUpperCase() }, 'abc123')).toBe(true);
  });

  it('recusa cadastro sem senha e tentativa com senha vazia', () => {
    // Cliente sem senha na Central nao "entra com senha vazia": ele nao entra.
    expect(conferirSenhaDoIxc({ senha: '' }, '')).toBe(false);
    expect(conferirSenhaDoIxc({}, 'qualquer')).toBe(false);
    expect(conferirSenhaDoIxc({ senha: '123456' }, '')).toBe(false);
  });
});
