import { describe, expect, it } from 'vitest';
import { Salas, type Conexao } from './salas';
import type { WebSocket } from 'ws';

const conexao = (customerId: string, salas: string[]): Conexao => ({
  socket: {} as WebSocket,
  identidade: { customerId, sessaoId: 's', appInstallId: 'a', ehEmpresa: false },
  salas: new Set(salas),
  vivo: true,
});

const CHAMADO = '11111111-1111-4111-8111-111111111111';

describe('roteamento por sala', () => {
  it('entrega ao cliente dono do chamado', () => {
    const salas = new Salas();
    const c = conexao('cliente-A', [CHAMADO]);
    salas.entrar(c);
    expect(salas.destinatarios('cliente-A', CHAMADO)).toEqual([c]);
  });

  it('NAO entrega a outro cliente, mesmo que ele tenha assinado a sala', () => {
    // O ponto do desenho: assinar e declarar interesse, nao ganhar permissao.
    const salas = new Salas();
    const intruso = conexao('cliente-B', [CHAMADO]);
    salas.entrar(intruso);
    expect(salas.destinatarios('cliente-A', CHAMADO)).toEqual([]);
  });

  it('nao entrega a quem nao assinou a sala', () => {
    const salas = new Salas();
    salas.entrar(conexao('cliente-A', []));
    expect(salas.destinatarios('cliente-A', CHAMADO)).toEqual([]);
  });

  it('entrega em todos os aparelhos do mesmo cliente', () => {
    const salas = new Salas();
    salas.entrar(conexao('cliente-A', [CHAMADO]));
    salas.entrar(conexao('cliente-A', [CHAMADO]));
    expect(salas.destinatarios('cliente-A', CHAMADO)).toHaveLength(2);
  });

  it('envelope sem cliente nao entrega a ninguem', () => {
    const salas = new Salas();
    salas.entrar(conexao('cliente-A', [CHAMADO]));
    expect(salas.destinatarios(null, CHAMADO)).toEqual([]);
  });

  it('sair limpa a conexao', () => {
    const salas = new Salas();
    const c = conexao('cliente-A', [CHAMADO]);
    salas.entrar(c);
    salas.sair(c);
    expect(salas.totalDeConexoes).toBe(0);
    expect(salas.destinatarios('cliente-A', CHAMADO)).toEqual([]);
  });

  it('presenca reflete quem esta com o chamado aberto', () => {
    const salas = new Salas();
    expect(salas.online('cliente-A', CHAMADO)).toBe(false);
    salas.entrar(conexao('cliente-A', [CHAMADO]));
    expect(salas.online('cliente-A', CHAMADO)).toBe(true);
  });
});
