import { verify } from 'jsonwebtoken';
import { conteudoToken, type ConteudoToken } from '@updown/contracts';
import type { IncomingMessage } from 'node:http';

/** Assinante do app: recebe so os proprios chamados, e so os que assinou. */
export interface IdentidadeDeCliente {
  tipo: 'cliente';
  customerId: string;
  sessaoId: string;
  appInstallId: string;
  ehEmpresa: boolean;
}

/**
 * Atendente do console: recebe os eventos dos departamentos do papel (`can` no
 * token, o mesmo recorte da fila — migration 016). Nao precisa assinar sala: a fila
 * precisa saber do chamado novo antes de alguem abri-lo.
 */
export interface IdentidadeDeAtendente {
  tipo: 'atendente';
  atendenteId: string;
  canais: string[];
  /** `iat` do token, para o corte de sessao (`staff:revogado:<id>`). */
  emitidoEm: number | undefined;
  /** `exp` do token, em segundos. O socket cai junto com o token. */
  expiraEm: number | undefined;
}

export type Identidade = IdentidadeDeCliente | IdentidadeDeAtendente;

/**
 * Autenticacao do socket no HANDSHAKE, nunca por query string.
 *
 * Token em query string aparece no log de acesso do proxy, no historico do navegador
 * e no Referer — e um token de 15 minutos vazado e uma sessao inteira de um assinante.
 *
 * Duas formas aceitas, ambas fora da URL:
 *   Authorization: Bearer <jwt>              (app Flutter e qualquer cliente nativo)
 *   Sec-WebSocket-Protocol: bearer, <jwt>    (navegador, que nao deixa por header)
 *
 * O token do parceiro do clube (`ptn`) e recusado: ele nao tem conversa nenhuma.
 */
export function identificar(req: IncomingMessage, segredo: string): Identidade | null {
  const token = extrairToken(req);
  if (!token) return null;

  try {
    const bruto = verify(token, segredo, { issuer: 'updown-app' }) as Record<string, unknown>;
    if (bruto.ptn === true) return null;
    if (bruto.stf === true) return atendente(bruto);

    const conteudo: ConteudoToken = conteudoToken.parse(bruto);
    return {
      tipo: 'cliente',
      customerId: conteudo.sub,
      sessaoId: conteudo.sid,
      appInstallId: conteudo.aid,
      ehEmpresa: conteudo.emp,
    };
  } catch {
    return null;
  }
}

function atendente(bruto: Record<string, unknown>): IdentidadeDeAtendente | null {
  if (typeof bruto.sub !== 'string') return null;
  // Token sem `can` e anterior ao departamento: escopo vazio, que nao recebe nada.
  // Mesma escolha do JwtAuthGuard da API — ausencia nunca vale por "todos".
  const canais = Array.isArray(bruto.can)
    ? bruto.can.filter((c): c is string => typeof c === 'string')
    : [];
  return {
    tipo: 'atendente',
    atendenteId: bruto.sub,
    canais,
    emitidoEm: typeof bruto.iat === 'number' ? bruto.iat : undefined,
    expiraEm: typeof bruto.exp === 'number' ? bruto.exp : undefined,
  };
}

/** O atendente atende este departamento? `*` e "todos", como no papel. */
export function atendeCanal(canais: readonly string[], canal: string): boolean {
  return canais.includes('*') || canais.includes(canal);
}

function extrairToken(req: IncomingMessage): string | null {
  const autorizacao = req.headers.authorization;
  if (autorizacao?.startsWith('Bearer ')) return autorizacao.slice(7).trim();

  const protocolo = req.headers['sec-websocket-protocol'];
  if (typeof protocolo === 'string') {
    const partes = protocolo.split(',').map((p) => p.trim());
    if (partes[0] === 'bearer' && partes[1]) return partes[1];
  }
  return null;
}
