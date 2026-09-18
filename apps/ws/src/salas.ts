import type { WebSocket } from 'ws';
import type { Identidade } from './autenticacao';

export interface Conexao {
  socket: WebSocket;
  identidade: Identidade;
  /** Chamados que este socket pediu para acompanhar. */
  salas: Set<string>;
  vivo: boolean;
}

/**
 * Quem esta conectado e em quais chamados.
 *
 * Indexado por cliente, nao so por chamado: a autorizacao de entrega compara o
 * `customerId` do envelope com o do socket. Assinar uma sala e uma declaracao de
 * interesse, nao uma permissao — quem assina chamado alheio simplesmente nao recebe,
 * porque o cliente do envelope nao bate.
 */
export class Salas {
  private readonly porCliente = new Map<string, Set<Conexao>>();

  entrar(conexao: Conexao): void {
    const id = conexao.identidade.customerId;
    const atual = this.porCliente.get(id) ?? new Set<Conexao>();
    atual.add(conexao);
    this.porCliente.set(id, atual);
  }

  sair(conexao: Conexao): void {
    const id = conexao.identidade.customerId;
    const atual = this.porCliente.get(id);
    if (!atual) return;
    atual.delete(conexao);
    if (atual.size === 0) this.porCliente.delete(id);
  }

  /** Conexoes do cliente que estao acompanhando este chamado. */
  destinatarios(customerId: string | null, chamadoId: string): Conexao[] {
    if (!customerId) return [];
    const conexoes = this.porCliente.get(customerId);
    if (!conexoes) return [];
    return [...conexoes].filter((c) => c.salas.has(chamadoId));
  }

  /** Alguem deste cliente esta com o chamado aberto agora? */
  online(customerId: string, chamadoId: string): boolean {
    return this.destinatarios(customerId, chamadoId).length > 0;
  }

  get totalDeConexoes(): number {
    let n = 0;
    for (const conexoes of this.porCliente.values()) n += conexoes.size;
    return n;
  }

  todas(): Conexao[] {
    return [...this.porCliente.values()].flatMap((c) => [...c]);
  }
}
