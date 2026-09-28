import { describe, expect, it } from 'vitest';
import { Salas, type Conexao } from './salas';
import type { WebSocket } from 'ws';

const conexao = (customerId: string, salas: string[]): Conexao => ({
  socket: {} as WebSocket,
  identidade: { tipo: 'cliente', customerId, sessaoId: 's', appInstallId: 'a', ehEmpresa: false },
  salas: new Set(salas),
  vivo: true,
});

const atendente = (canais: string[], salas: string[] = []): Conexao => ({
  socket: {} as WebSocket,
  identidade: {
    tipo: 'atendente',
    atendenteId: 'at-1',
    canais,
    emitidoEm: undefined,
    expiraEm: undefined,
  },
  salas: new Set(salas),
  vivo: true,
});

const CHAMADO = '11111111-1111-4111-8111-111111111111';
const paraCliente = (customerId: string | null) => ({ customerId, atendentes: false });

describe('roteamento por sala', () => {
  it('entrega ao cliente dono do chamado', () => {
    const salas = new Salas();
    const c = conexao('cliente-A', [CHAMADO]);
    salas.entrar(c);
    expect(salas.destinatarios(paraCliente('cliente-A'), CHAMADO)).toEqual([c]);
  });

  it('NAO entrega a outro cliente, mesmo que ele tenha assinado a sala', () => {
    // O ponto do desenho: assinar e declarar interesse, nao ganhar permissao.
    const salas = new Salas();
    const intruso = conexao('cliente-B', [CHAMADO]);
    salas.entrar(intruso);
    expect(salas.destinatarios(paraCliente('cliente-A'), CHAMADO)).toEqual([]);
  });

  it('nao entrega a quem nao assinou a sala', () => {
    const salas = new Salas();
    salas.entrar(conexao('cliente-A', []));
    expect(salas.destinatarios(paraCliente('cliente-A'), CHAMADO)).toEqual([]);
  });

  it('entrega em todos os aparelhos do mesmo cliente', () => {
    const salas = new Salas();
    salas.entrar(conexao('cliente-A', [CHAMADO]));
    salas.entrar(conexao('cliente-A', [CHAMADO]));
    expect(salas.destinatarios(paraCliente('cliente-A'), CHAMADO)).toHaveLength(2);
  });

  it('envelope sem cliente nao entrega a nenhum cliente', () => {
    const salas = new Salas();
    salas.entrar(conexao('cliente-A', [CHAMADO]));
    expect(salas.destinatarios(paraCliente(null), CHAMADO)).toEqual([]);
  });

  it('sair limpa a conexao', () => {
    const salas = new Salas();
    const c = conexao('cliente-A', [CHAMADO]);
    salas.entrar(c);
    salas.sair(c);
    expect(salas.totalDeConexoes).toBe(0);
    expect(salas.destinatarios(paraCliente('cliente-A'), CHAMADO)).toEqual([]);
  });

  it('presenca reflete quem esta com o chamado aberto', () => {
    const salas = new Salas();
    expect(salas.online('cliente-A', CHAMADO)).toBe(false);
    salas.entrar(conexao('cliente-A', [CHAMADO]));
    expect(salas.online('cliente-A', CHAMADO)).toBe(true);
  });
});

describe('roteamento para o console (departamento)', () => {
  const doSuporte = { customerId: 'cliente-A', atendentes: true, canal: 'suporte' };

  it('atendente do departamento recebe sem assinar sala — a fila precisa do chamado novo', () => {
    const salas = new Salas();
    const a = atendente(['suporte']);
    salas.entrar(a);
    expect(salas.destinatarios(doSuporte, CHAMADO)).toEqual([a]);
  });

  it('atendente de OUTRO departamento nao recebe, nem assinando a sala', () => {
    const salas = new Salas();
    salas.entrar(atendente(['financeiro'], [CHAMADO]));
    expect(salas.destinatarios(doSuporte, CHAMADO)).toEqual([]);
  });

  it('`*` atende todos os departamentos', () => {
    const salas = new Salas();
    salas.entrar(atendente(['*']));
    expect(salas.destinatarios(doSuporte, CHAMADO)).toHaveLength(1);
  });

  it('escopo vazio nao recebe nada — ausencia nunca vale por "todos"', () => {
    const salas = new Salas();
    salas.entrar(atendente([]));
    expect(salas.destinatarios(doSuporte, CHAMADO)).toEqual([]);
  });

  it('envelope so para o cliente nao chega ao console', () => {
    const salas = new Salas();
    salas.entrar(atendente(['*']));
    expect(salas.destinatarios({ ...doSuporte, atendentes: false }, CHAMADO)).toEqual([]);
  });

  it('evento sem departamento (digitando) vai so a quem esta com a conversa aberta', () => {
    const salas = new Salas();
    const comAConversa = atendente(['*'], [CHAMADO]);
    salas.entrar(comAConversa);
    salas.entrar(atendente(['*']));
    const digitando = { customerId: 'cliente-A', atendentes: true };
    expect(salas.destinatarios(digitando, CHAMADO)).toEqual([comAConversa]);
  });

  it('cliente e atendente recebem o mesmo evento, cada um pela sua regra', () => {
    const salas = new Salas();
    salas.entrar(conexao('cliente-A', [CHAMADO]));
    salas.entrar(atendente(['suporte']));
    expect(salas.destinatarios(doSuporte, CHAMADO)).toHaveLength(2);
    expect(salas.totalDeConexoes).toBe(2);
  });
});
