import { createVerify, generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { assercaoDaConta, ClienteFcm, lerCredencial, type CredencialFcm, type MensagemFcm } from './fcm';

/**
 * O cliente do FCM decide quando um token morreu — e apagar token errado desliga o
 * aviso de um assinante sem ninguém perceber.
 */

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const cred: CredencialFcm = {
  projectId: 'updown-app',
  clientEmail: 'push@updown-app.iam.gserviceaccount.com',
  privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  tokenUri: 'https://oauth2.googleapis.com/token',
};

const mensagem: MensagemFcm = {
  token: 't'.repeat(40),
  notification: { title: 'Atendimento UpDown', body: 'oi' },
  data: { tipo: 'mensagem', chamadoId: 'ch1' },
  android: { priority: 'HIGH', notification: { channel_id: 'atendimento' } },
};

const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

/** Google de mentira: token OAuth sempre, e a resposta do envio que o teste mandar. */
function google(respostaDoEnvio: () => Response) {
  return vi.fn(async (url: string | URL | Request) =>
    String(url).includes('oauth2') ? json(200, { access_token: 'acesso', expires_in: 3600 }) : respostaDoEnvio(),
  );
}

const erroFcm = (status: number, codigoGoogle: string, codigoFcm: string | null, mensagemErro = '') =>
  json(status, {
    error: {
      status: codigoGoogle,
      message: mensagemErro,
      details: codigoFcm ? [{ '@type': 'type.googleapis.com/google.firebase.fcm.v1.FcmError', errorCode: codigoFcm }] : [],
    },
  });

describe('credencial', () => {
  it('lê a conta de serviço do Firebase', () => {
    const pasta = mkdtempSync(join(tmpdir(), 'fcm-'));
    const caminho = join(pasta, 'conta.json');
    writeFileSync(
      caminho,
      JSON.stringify({ type: 'service_account', project_id: 'p', client_email: 'e@x', private_key: 'k' }),
    );
    expect(lerCredencial(caminho)).toMatchObject({ projectId: 'p', clientEmail: 'e@x', privateKey: 'k' });
  });

  it('recusa o google-services.json do app (não é conta de serviço)', () => {
    const pasta = mkdtempSync(join(tmpdir(), 'fcm-'));
    const caminho = join(pasta, 'google-services.json');
    writeFileSync(caminho, JSON.stringify({ project_info: { project_id: 'p' }, client: [] }));
    expect(() => lerCredencial(caminho)).toThrow(/conta de serviço/);
  });

  it('arquivo que não existe derruba a partida com o caminho no erro', () => {
    expect(() => lerCredencial('/nao/existe.json')).toThrow(/\/nao\/existe\.json/);
  });
});

describe('asserção da conta de serviço', () => {
  it('é um JWT RS256 que a chave pública confere, com o escopo do FCM', () => {
    const jwt = assercaoDaConta(cred, 1_000_000);
    const [cabecalho, corpo, assinatura] = jwt.split('.');
    const ok = createVerify('RSA-SHA256')
      .update(`${cabecalho}.${corpo}`)
      .verify(publicKey, Buffer.from(assinatura!, 'base64url'));
    expect(ok).toBe(true);
    expect(JSON.parse(Buffer.from(corpo!, 'base64url').toString())).toEqual({
      iss: cred.clientEmail,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: cred.tokenUri,
      iat: 1_000_000,
      exp: 1_003_600,
    });
  });
});

describe('envio', () => {
  it('manda para o projeto certo, com o token OAuth, e reaproveita o token', async () => {
    const buscar = google(() => json(200, { name: 'projects/updown-app/messages/1' }));
    const fcm = new ClienteFcm(cred, 5000, buscar as unknown as typeof fetch);
    expect(await fcm.enviar(mensagem)).toBe('enviado');
    expect(await fcm.enviar(mensagem)).toBe('enviado');

    const envios = buscar.mock.calls.filter(([u]) => String(u).includes('fcm.googleapis.com'));
    expect(envios).toHaveLength(2);
    expect(String(envios[0]![0])).toBe('https://fcm.googleapis.com/v1/projects/updown-app/messages:send');
    const init = (envios[0] as unknown as [string, RequestInit])[1];
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer acesso');
    expect(JSON.parse(init.body as string)).toEqual({ message: mensagem });
    // Um token OAuth para os dois envios.
    expect(buscar.mock.calls.filter(([u]) => String(u).includes('oauth2'))).toHaveLength(1);
  });

  it('app desinstalado (UNREGISTERED) é destino inválido', async () => {
    const fcm = new ClienteFcm(cred, 5000, google(() => erroFcm(404, 'NOT_FOUND', 'UNREGISTERED')) as never);
    expect(await fcm.enviar(mensagem)).toBe('destino_invalido');
  });

  it('token mal formado é destino inválido', async () => {
    const r = () => erroFcm(400, 'INVALID_ARGUMENT', 'INVALID_ARGUMENT', 'The registration token is not a valid FCM registration token');
    const fcm = new ClienteFcm(cred, 5000, google(r) as never);
    expect(await fcm.enviar(mensagem)).toBe('destino_invalido');
  });

  it('corpo inválido por defeito nosso NÃO apaga o token: lança', async () => {
    const r = () => erroFcm(400, 'INVALID_ARGUMENT', 'INVALID_ARGUMENT', 'Invalid value at message.android.ttl');
    const fcm = new ClienteFcm(cred, 5000, google(r) as never);
    await expect(fcm.enviar(mensagem)).rejects.toThrow(/400 INVALID_ARGUMENT/);
  });

  it('instabilidade do Google lança, para a fila tentar de novo', async () => {
    const fcm = new ClienteFcm(cred, 5000, google(() => erroFcm(503, 'UNAVAILABLE', 'UNAVAILABLE')) as never);
    await expect(fcm.enviar(mensagem)).rejects.toThrow(/503/);
  });

  it('conta de serviço recusada diz isso, sem o corpo da mensagem', async () => {
    const buscar = vi.fn(async () => json(400, { error: 'invalid_grant' }));
    const fcm = new ClienteFcm(cred, 5000, buscar as never);
    const erro = await fcm.enviar(mensagem).catch((e: Error) => e);
    expect((erro as Error).message).toMatch(/recusou a conta de serviço/);
    expect((erro as Error).message).not.toContain('oi');
  });
});
