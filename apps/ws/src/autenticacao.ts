import { verify } from 'jsonwebtoken';
import { conteudoToken, type ConteudoToken } from '@updown/contracts';
import type { IncomingMessage } from 'node:http';

export interface Identidade {
  customerId: string;
  sessaoId: string;
  appInstallId: string;
  ehEmpresa: boolean;
}

/**
 * Autenticacao do socket no HANDSHAKE, nunca por query string.
 *
 * Token em query string aparece no log de acesso do proxy, no historico do navegador
 * e no Referer — e um token de 15 minutos vazado e uma sessao inteira de um assinante.
 *
 * Duas formas aceitas, ambas fora da URL:
 *   Authorization: Bearer <jwt>              (app Flutter e qualquer cliente nativo)
 *   Sec-WebSocket-Protocol: bearer, <jwt>    (navegador, que nao deixa por header)
 */
export function identificar(req: IncomingMessage, segredo: string): Identidade | null {
  const token = extrairToken(req);
  if (!token) return null;

  try {
    const bruto = verify(token, segredo, { issuer: 'updown-app' });
    const conteudo: ConteudoToken = conteudoToken.parse(bruto);
    return {
      customerId: conteudo.sub,
      sessaoId: conteudo.sid,
      appInstallId: conteudo.aid,
      ehEmpresa: conteudo.emp,
    };
  } catch {
    return null;
  }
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

/** O navegador espera o servidor ecoar um subprotocolo que ele ofereceu. */
