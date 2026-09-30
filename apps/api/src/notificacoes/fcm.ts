import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';

/**
 * Cliente mínimo do Firebase Cloud Messaging (API HTTP v1).
 *
 * Sem `firebase-admin`: o que a API usa dele é um POST e um token OAuth assinado com a
 * chave da conta de serviço — o pacote traz Firestore, Auth e Storage junto, e cada
 * dependência a mais é uma que precisa de atualização de segurança.
 */

export interface CredencialFcm {
  projectId: string;
  clientEmail: string;
  privateKey: string;
  tokenUri: string;
}

/** Mensagem no formato do `messages:send` (campo `message`). */
export interface MensagemFcm {
  token?: string;
  topic?: string;
  notification: { title: string; body: string; image?: string };
  /** Só texto: o FCM recusa valor que não seja string. */
  data: Record<string, string>;
  android: {
    priority: 'HIGH' | 'NORMAL';
    ttl?: string;
    notification: {
      channel_id: string;
      tag?: string;
      icon?: string;
      color?: string;
    };
  };
}

/**
 * `destino_invalido` é o aparelho que desinstalou o app ou trocou de token: o FCM
 * responde UNREGISTERED e o token não volta a valer. Quem chama apaga o token.
 */
export type ResultadoDoEnvio = 'enviado' | 'destino_invalido';

const ESCOPO = 'https://www.googleapis.com/auth/firebase.messaging';

/**
 * Lê o JSON da conta de serviço na partida. Arquivo errado derruba a API na hora, com
 * o motivo — não no primeiro aviso, quando ninguém está olhando o log.
 */
export function lerCredencial(caminho: string): CredencialFcm {
  let bruto: unknown;
  try {
    bruto = JSON.parse(readFileSync(caminho, 'utf8'));
  } catch (erro) {
    throw new Error(
      `FCM_CREDENCIAL: não consegui ler ${caminho} (${erro instanceof Error ? erro.message : String(erro)})`,
    );
  }
  const j = bruto as Record<string, unknown>;
  const texto = (k: string) => (typeof j[k] === 'string' && j[k] ? (j[k] as string) : null);
  const projectId = texto('project_id');
  const clientEmail = texto('client_email');
  const privateKey = texto('private_key');
  if (j.type !== 'service_account' || !projectId || !clientEmail || !privateKey) {
    throw new Error(
      'FCM_CREDENCIAL: o arquivo não é a chave de uma conta de serviço do Firebase ' +
        '(Configurações do projeto → Contas de serviço → Gerar nova chave privada).',
    );
  }
  return {
    projectId,
    clientEmail,
    privateKey,
    tokenUri: texto('token_uri') ?? 'https://oauth2.googleapis.com/token',
  };
}

const base64url = (b: Buffer | string) => Buffer.from(b).toString('base64url');

/** JWT de asserção da conta de serviço (RFC 7523), assinado com RS256. */
export function assercaoDaConta(cred: CredencialFcm, agoraS = Math.floor(Date.now() / 1000)): string {
  const cabecalho = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const corpo = base64url(
    JSON.stringify({ iss: cred.clientEmail, scope: ESCOPO, aud: cred.tokenUri, iat: agoraS, exp: agoraS + 3600 }),
  );
  const assinatura = createSign('RSA-SHA256').update(`${cabecalho}.${corpo}`).sign(cred.privateKey);
  return `${cabecalho}.${corpo}.${base64url(assinatura)}`;
}

/**
 * O token OAuth vale uma hora; renovamos com cinco minutos de folga. Cada aviso pedindo
 * token novo seria uma ida a mais ao Google por celular.
 */
export class ClienteFcm {
  private acesso?: { token: string; venceEm: number };

  constructor(
    private readonly cred: CredencialFcm,
    private readonly timeoutMs: number,
    private readonly buscar: typeof fetch = fetch,
  ) {}

  async enviar(mensagem: MensagemFcm): Promise<ResultadoDoEnvio> {
    const resposta = await this.buscar(
      `https://fcm.googleapis.com/v1/projects/${this.cred.projectId}/messages:send`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${await this.tokenDeAcesso()}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ message: mensagem }),
        signal: AbortSignal.timeout(this.timeoutMs),
      },
    );
    if (resposta.ok) return 'enviado';

    const erro = await resposta.json().catch(() => null);
    const { codigo, mensagem: detalhe } = lerErro(erro);
    if (codigo === 'UNREGISTERED' || resposta.status === 404) return 'destino_invalido';
    // Token mal formado (lixo gravado por versão antiga, por exemplo) também não volta a
    // valer. Só por esta frase: outro INVALID_ARGUMENT é defeito NOSSO no corpo, e
    // tratá-lo como destino inválido apagaria o token de todo mundo.
    if (codigo === 'INVALID_ARGUMENT' && /registration token/i.test(detalhe)) return 'destino_invalido';
    if (resposta.status === 401) this.acesso = undefined;
    // O corpo da nossa mensagem não vai para o erro: ele tem o texto da conversa.
    throw new Error(`FCM respondeu ${resposta.status} ${codigo}: ${detalhe.slice(0, 200)}`);
  }

  private async tokenDeAcesso(): Promise<string> {
    if (this.acesso && this.acesso.venceEm > Date.now()) return this.acesso.token;
    const resposta = await this.buscar(this.cred.tokenUri, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: assercaoDaConta(this.cred),
      }).toString(),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    const j = (await resposta.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null;
    if (!resposta.ok || !j?.access_token) {
      throw new Error(`Google recusou a conta de serviço do FCM (${resposta.status})`);
    }
    const segundos = typeof j.expires_in === 'number' ? j.expires_in : 3600;
    this.acesso = { token: j.access_token, venceEm: Date.now() + Math.max(60, segundos - 300) * 1000 };
    return j.access_token;
  }
}

function lerErro(corpo: unknown): { codigo: string; mensagem: string } {
  const erro = (corpo as { error?: { status?: unknown; message?: unknown; details?: unknown } } | null)?.error;
  const detalhes = Array.isArray(erro?.details) ? (erro.details as { errorCode?: unknown }[]) : [];
  // O código específico do FCM (UNREGISTERED) vem nos detalhes; o `status` é o genérico
  // do Google (NOT_FOUND).
  const doFcm = detalhes.find((d) => typeof d.errorCode === 'string')?.errorCode;
  return {
    codigo: typeof doFcm === 'string' ? doFcm : typeof erro?.status === 'string' ? erro.status : 'DESCONHECIDO',
    mensagem: typeof erro?.message === 'string' ? erro.message : '',
  };
}
