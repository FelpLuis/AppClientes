import type { EnvelopeDeEvento } from '@updown/contracts';
import type { WebSocket } from 'ws';
import { atendeCanal, type Identidade, type IdentidadeDeAtendente } from './autenticacao';

export interface Conexao {
  socket: WebSocket;
  identidade: Identidade;
  /** Chamados que este socket pediu para acompanhar. */
  salas: Set<string>;
  vivo: boolean;
}

type Destino = EnvelopeDeEvento['para'];

/**
 * Quem esta conectado e em quais chamados.
 *
 * Cliente: indexado por `customerId`, porque a autorizacao de entrega compara o
 * cliente do envelope com o do socket. Assinar uma sala e uma declaracao de
 * interesse, nao uma permissao — quem assina chamado alheio simplesmente nao recebe,
 * porque o cliente do envelope nao bate.
 *
 * Atendente: recebe pelo DEPARTAMENTO do envelope, sem assinar nada. A fila precisa
 * saber do chamado novo antes de alguem abri-lo, e o recorte e o mesmo da rota
 * `/tickets/queue` (§6.2). Evento sem departamento (digitando e presenca, que nascem
 * no socket do cliente) vai so ao atendente que esta com aquela conversa aberta.
 */
export class Salas {
  private readonly porCliente = new Map<string, Set<Conexao>>();
  private readonly atendentes = new Set<Conexao>();

  entrar(conexao: Conexao): void {
    if (conexao.identidade.tipo === 'atendente') {
      this.atendentes.add(conexao);
      return;
    }
    const id = conexao.identidade.customerId;
    const atual = this.porCliente.get(id) ?? new Set<Conexao>();
    atual.add(conexao);
    this.porCliente.set(id, atual);
  }

  sair(conexao: Conexao): void {
    if (conexao.identidade.tipo === 'atendente') {
      this.atendentes.delete(conexao);
      return;
    }
    const id = conexao.identidade.customerId;
    const atual = this.porCliente.get(id);
    if (!atual) return;
    atual.delete(conexao);
    if (atual.size === 0) this.porCliente.delete(id);
  }

  /** Quem recebe este evento: o cliente dono (se assinou) e os atendentes do departamento. */
  destinatarios(para: Destino, chamadoId: string): Conexao[] {
    const clientes = this.doCliente(para.customerId, chamadoId);
    if (!para.atendentes) return clientes;
    const canal = para.canal ?? null;
    const atendentes = [...this.atendentes].filter((c) => {
      const { canais } = c.identidade as IdentidadeDeAtendente;
      return canal ? atendeCanal(canais, canal) : c.salas.has(chamadoId);
    });
    return [...clientes, ...atendentes];
  }

  /** Conexoes do cliente que estao acompanhando este chamado. */
  private doCliente(customerId: string | null, chamadoId: string): Conexao[] {
    if (!customerId) return [];
    const conexoes = this.porCliente.get(customerId);
    if (!conexoes) return [];
    return [...conexoes].filter((c) => c.salas.has(chamadoId));
  }

  /** Alguem deste cliente esta com o chamado aberto agora? */
  online(customerId: string, chamadoId: string): boolean {
    return this.doCliente(customerId, chamadoId).length > 0;
  }

  get totalDeConexoes(): number {
    let n = this.atendentes.size;
    for (const conexoes of this.porCliente.values()) n += conexoes.size;
    return n;
  }

  todas(): Conexao[] {
    return [...[...this.porCliente.values()].flatMap((c) => [...c]), ...this.atendentes];
  }
}
