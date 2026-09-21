import { describe, expect, it, vi } from 'vitest';
import { Disjuntor } from './disjuntor';
import { FalhaDeIntegracao } from './portas';

const regra = {
  falhasParaAbrir: 3,
  janelaDeFalhasMs: 1000,
  esperaParaMeioAbertoMs: 200,
  timeoutMs: 100,
};

const falha = () => Promise.reject(new Error('caiu'));
const sucesso = () => Promise.resolve('ok');

describe('disjuntor', () => {
  it('deixa passar enquanto está funcionando', async () => {
    const d = new Disjuntor('ixc', regra);
    await expect(d.executar('teste', sucesso)).resolves.toBe('ok');
    expect(d.estadoAtual).toBe('fechado');
  });

  it('abre depois de falhas seguidas e recusa na hora', async () => {
    const d = new Disjuntor('ixc', regra);
    for (let i = 0; i < 3; i += 1) {
      await expect(d.executar('teste', falha)).rejects.toThrow();
    }
    expect(d.estadoAtual).toBe('aberto');

    // Com o circuito aberto a recusa é imediata: melhor dizer "tente depois" agora do
    // que deixar o cliente esperando por algo que já sabemos que vai falhar.
    const t0 = Date.now();
    await expect(d.executar('teste', falha)).rejects.toMatchObject({
      tipo: 'circuito_aberto',
    });
    expect(Date.now() - t0).toBeLessThan(50);
  });

  it('falha antiga não conta: a janela é deslizante', async () => {
    vi.useFakeTimers();
    const d = new Disjuntor('ixc', regra);

    await expect(d.executar('teste', falha)).rejects.toThrow();
    await expect(d.executar('teste', falha)).rejects.toThrow();
    vi.advanceTimersByTime(1500);
    await expect(d.executar('teste', falha)).rejects.toThrow();

    expect(d.estadoAtual, 'duas falhas velhas não deveriam somar com a nova').toBe('fechado');
    vi.useRealTimers();
  });

  it('vira meio-aberto depois da espera e fecha se der certo', async () => {
    const d = new Disjuntor('ixc', regra);
    for (let i = 0; i < 3; i += 1) {
      await expect(d.executar('teste', falha)).rejects.toThrow();
    }

    await new Promise((r) => setTimeout(r, 250));
    await expect(d.executar('teste', sucesso)).resolves.toBe('ok');
    expect(d.estadoAtual).toBe('fechado');
  });

  it('falhar no meio-aberto reabre na hora, sem esperar o limite de novo', async () => {
    const d = new Disjuntor('ixc', regra);
    for (let i = 0; i < 3; i += 1) {
      await expect(d.executar('teste', falha)).rejects.toThrow();
    }

    await new Promise((r) => setTimeout(r, 250));
    await expect(d.executar('teste', falha)).rejects.toThrow();
    expect(d.estadoAtual).toBe('aberto');
  });

  it('corta a chamada que passa do tempo', async () => {
    const d = new Disjuntor('genieacs', regra);
    const lenta = () => new Promise((r) => setTimeout(() => r('tarde demais'), 500));

    await expect(d.executar('lenta', lenta)).rejects.toMatchObject({ tipo: 'timeout' });
  });

  it('a mensagem para o cliente não cita o sistema que caiu', () => {
    const erro = new FalhaDeIntegracao('ixc', 'circuito_aberto', 'ixc fora do ar');
    expect(erro.mensagemParaOCliente).not.toContain('ixc');
    expect(erro.mensagemParaOCliente).toMatch(/instável|tente de novo/i);
  });
});
