import { afterEach, describe, expect, it, vi } from 'vitest';
import { carregarConfig } from '../config/config';
import { GenieAcsHttp } from './genieacs.http';
import { caminhosDaSenha, GenieAcsRealNoTr069, parametrosDaMudanca } from './genieacs.real';
import { FalhaDeIntegracao } from './portas';

/**
 * Duas coisas têm teste aqui, e são as duas que o adaptador falso não conseguia
 * errar porque não fazia nada:
 *
 *  1. **Quais parâmetros recebem a senha do cliente.** Errar para menos deixa uma
 *     faixa com a senha antiga; errar para mais troca a senha da rede de convidado,
 *     ou manda um caminho que o aparelho não tem — e o GenieACS recusa a tarefa
 *     inteira, as duas faixas junto.
 *  2. **Que 202 não é sucesso.** Era exatamente essa confusão, no adaptador falso,
 *     que fazia a tela dizer "a senha nova já está valendo" sem nada ter valido.
 */

/** Um parâmetro como o GenieACS devolve: valor e metadados no mesmo objeto. */
const param = (valor: string, gravavel = true) => ({
  _value: valor,
  _timestamp: '2026-09-22T12:00:00.000Z',
  _writable: gravavel,
});

const INSTANCIAS_TR098 = ['1', '5'];
const INSTANCIAS_TR181 = ['1', '2'];

const wlan = (instancias: Record<string, unknown>) => ({
  InternetGatewayDevice: { LANDevice: { '1': { WLANConfiguration: instancias } } },
});

describe('caminhos da senha do Wi-Fi na árvore TR-069', () => {
  it('acha a senha nas duas faixas quando ela mora direto na WLANConfiguration', () => {
    const aparelho = wlan({
      '1': { SSID: param('UpDown-A1B2'), KeyPassphrase: param('') },
      '5': { SSID: param('UpDown-A1B2_5G'), KeyPassphrase: param('') },
    });

    expect(caminhosDaSenha(aparelho, INSTANCIAS_TR098, INSTANCIAS_TR181)).toEqual([
      'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.KeyPassphrase',
      'InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.KeyPassphrase',
    ]);
  });

  it('desce até PreSharedKey.1, que é onde parte dos firmwares ZTE guarda a senha', () => {
    const aparelho = wlan({
      '1': { PreSharedKey: { '1': { KeyPassphrase: param(''), PreSharedKey: param('') } } },
    });

    expect(caminhosDaSenha(aparelho, ['1'], [])).toEqual([
      'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.PreSharedKey.1.KeyPassphrase',
    ]);
  });

  it('nunca escreve a frase no PreSharedKey, que e a chave hexadecimal de 64 digitos', () => {
    // A frase do cliente num campo hexBinary faz a ONU recusar com falha 9007, e o
    // GenieACS derruba a tarefa inteira: as duas faixas ficam com a senha velha.
    const aparelho = wlan({
      '1': {
        KeyPassphrase: param(''),
        PreSharedKey: { '1': { KeyPassphrase: param(''), PreSharedKey: param('') } },
      },
      '5': { KeyPassphrase: param('') },
    });

    const caminhos = caminhosDaSenha(aparelho, INSTANCIAS_TR098, INSTANCIAS_TR181);
    expect(caminhos.some((c) => c.endsWith('.PreSharedKey'))).toBe(false);
    expect(caminhos).toHaveLength(3);
  });

  it('aceita o prefixo da ZTE, que tem hifen', () => {
    // `X_ZTE-COM_`: um `[A-Z0-9_]` no prefixo deixaria este de fora em silêncio.
    const aparelho = wlan({ '1': { 'X_ZTE-COM_KeyPassphrase': param(''), SSID: param('rede') } });

    expect(caminhosDaSenha(aparelho, ['1'], [])).toEqual([
      'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.X_ZTE-COM_KeyPassphrase',
    ]);
  });

  it('nao mexe na rede de convidado', () => {
    // 2 a 4 e 6 a 8 sao as redes de convidado. O cliente pediu para trocar a senha
    // da rede dele; trocar a das outras derruba a TV da sala sem ele ter pedido.
    const aparelho = wlan({
      '1': { KeyPassphrase: param('') },
      '2': { KeyPassphrase: param('') },
      '5': { KeyPassphrase: param('') },
      '6': { KeyPassphrase: param('') },
    });

    const caminhos = caminhosDaSenha(aparelho, INSTANCIAS_TR098, INSTANCIAS_TR181);
    expect(caminhos).toHaveLength(2);
    expect(caminhos.some((c) => c.includes('WLANConfiguration.2.'))).toBe(false);
    expect(caminhos.some((c) => c.includes('WLANConfiguration.6.'))).toBe(false);
  });

  it('ignora parametro que o ACS marcou como somente leitura', () => {
    const aparelho = wlan({
      '1': {
        KeyPassphrase: param('', false),
        PreSharedKey: { '1': { KeyPassphrase: param('') } },
      },
    });

    expect(caminhosDaSenha(aparelho, ['1'], [])).toEqual([
      'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.PreSharedKey.1.KeyPassphrase',
    ]);
  });

  it('tenta quando o ACS nao diz se o parametro e gravavel', () => {
    // Ausente é "o ACS não disse", não "não pode". O pior caso de tentar é o ACS
    // recusar a tarefa; o pior caso de desistir é o cliente sem troca de senha.
    const aparelho = wlan({ '1': { KeyPassphrase: { _value: '' } } });

    expect(caminhosDaSenha(aparelho, ['1'], [])).toHaveLength(1);
  });

  it('acha a senha em aparelho que responde em TR-181', () => {
    const aparelho = {
      Device: {
        WiFi: {
          AccessPoint: {
            '1': { Security: { KeyPassphrase: param(''), ModeEnabled: param('WPA2-Personal') } },
            '2': { Security: { KeyPassphrase: param('') } },
          },
        },
      },
    };

    expect(caminhosDaSenha(aparelho, [], INSTANCIAS_TR181)).toEqual([
      'Device.WiFi.AccessPoint.1.Security.KeyPassphrase',
      'Device.WiFi.AccessPoint.2.Security.KeyPassphrase',
    ]);
  });

  it('devolve vazio quando o aparelho nao expoe caminho conhecido', () => {
    // Vazio faz o adaptador recusar. Uma tarefa `setParameterValues` sem parâmetro
    // nenhum o ACS aceitaria com 200, e a tela diria "pronto".
    const aparelho = wlan({ '1': { SSID: param('rede'), Enable: param('1') } });

    expect(caminhosDaSenha(aparelho, INSTANCIAS_TR098, INSTANCIAS_TR181)).toEqual([]);
  });

  it('nao confunde metadado do GenieACS com parametro', () => {
    const aparelho = wlan({ '1': { _object: true, _writable: false, KeyPassphrase: param('') } });

    expect(caminhosDaSenha(aparelho, ['1'], [])).toEqual([
      'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.KeyPassphrase',
    ]);
  });

  it('atravessa aparelho vazio sem explodir', () => {
    expect(caminhosDaSenha({}, INSTANCIAS_TR098, INSTANCIAS_TR181)).toEqual([]);
  });
});

// --------------------------------------------------------------- NBI

const ENV_MINIMO = {
  DATABASE_URL: 'postgresql://x@localhost:5432/x',
  DATABASE_URL_APP: 'postgresql://x@localhost:5432/x',
  REDIS_URL: 'redis://localhost:6379',
  S3_ENDPOINT: 'http://localhost:9000',
  MINIO_ROOT_USER: 'x',
  MINIO_ROOT_PASSWORD: 'x',
  FIELD_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
  DOC_HASH_PEPPER: Buffer.alloc(32, 2).toString('base64'),
  JWT_SECRET: 'x'.repeat(40),
  GENIEACS_BASE_URL: 'http://acs.exemplo:7557',
  IXC_BASE_URL: 'http://ixc.exemplo/webservice/v1',
  IXC_TOKEN: '1:x',
};

/** Resposta do `fetch` com só o que este cliente lê. */
const resposta = (status: number) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    text: async () => '',
    json: async () => [],
  }) as Response;

describe('NBI do GenieACS', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('trata 202 como aparelho fora do ar, nao como sucesso', async () => {
    // 202 é "guardei a tarefa para quando ele aparecer". Tratar como 200 é o
    // defeito que gerou este adaptador.
    carregarConfig(ENV_MINIMO as unknown as NodeJS.ProcessEnv);
    vi.stubGlobal('fetch', vi.fn(async () => resposta(202)));

    const http = new GenieAcsHttp();
    const erro = await http
      .executarTarefa('ACME-ONU-1', { name: 'reboot' }, 'reboot')
      .catch((e: unknown) => e);

    expect(erro).toBeInstanceOf(FalhaDeIntegracao);
    expect((erro as FalhaDeIntegracao).tipo).toBe('aparelho_offline');
    // O cliente precisa saber que a ação é dele, não nossa.
    expect((erro as FalhaDeIntegracao).mensagemParaOCliente).toContain('ligado');
  });

  it('pede connection_request e codifica o id do aparelho na URL', async () => {
    carregarConfig(ENV_MINIMO as unknown as NodeJS.ProcessEnv);
    const falso = vi.fn(async () => resposta(200));
    vi.stubGlobal('fetch', falso);

    // Serial com barra existe, e concatenar cru montaria outra URL.
    await new GenieAcsHttp().executarTarefa('ACME-ONU/1', { name: 'reboot' }, 'reboot');

    const [url] = falso.mock.calls[0]! as unknown as [string, RequestInit];
    // `timeout` explícito: o padrão do NBI (3 s) é pouco para a ZTE ler o Wi-Fi.
    expect(url).toBe(
      'http://acs.exemplo:7557/devices/ACME-ONU%2F1/tasks?connection_request&timeout=6500',
    );
  });

  it('nao manda Authorization quando o NBI nao pede autenticacao', async () => {
    carregarConfig(ENV_MINIMO as unknown as NodeJS.ProcessEnv);
    const falso = vi.fn(async () => resposta(200));
    vi.stubGlobal('fetch', falso);

    await new GenieAcsHttp().executarTarefa('ONU-1', { name: 'reboot' }, 'reboot');

    const [, init] = falso.mock.calls[0]! as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it('manda Basic quando ha usuario', async () => {
    carregarConfig({
      ...ENV_MINIMO,
      GENIEACS_USER: 'app',
      GENIEACS_PASSWORD: 'segredo',
    } as unknown as NodeJS.ProcessEnv);
    const falso = vi.fn(async () => resposta(200));
    vi.stubGlobal('fetch', falso);

    await new GenieAcsHttp().executarTarefa('ONU-1', { name: 'reboot' }, 'reboot');

    const [, init] = falso.mock.calls[0]! as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>).Authorization).toBe(
      `Basic ${Buffer.from('app:segredo').toString('base64')}`,
    );
  });

  it('erro de rede vira FalhaDeIntegracao sem carregar a URL junto', async () => {
    // A URL da consulta leva o login PPPoE do cliente. A mensagem do erro não pode
    // arrastá-lo para o log.
    carregarConfig(ENV_MINIMO as unknown as NodeJS.ProcessEnv);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw Object.assign(new Error('connect ECONNREFUSED http://acs.exemplo:7557/devices/?query=joao'), {
          name: 'TypeError',
        });
      }),
    );

    const erro = await new GenieAcsHttp()
      .consultar({ _id: 'x' }, ['_id'])
      .catch((e: unknown) => e);

    expect(erro).toBeInstanceOf(FalhaDeIntegracao);
    expect((erro as FalhaDeIntegracao).tipo).toBe('indisponivel');
    expect((erro as Error).message).not.toContain('joao');
  });

  it('tira da fila a tarefa que o 202 deixou para depois', async () => {
    // Sem isto a senha mudaria no próximo informe da ONU, minutos depois de o app
    // ter dito ao cliente que não deu certo.
    carregarConfig(ENV_MINIMO as unknown as NodeJS.ProcessEnv);
    const falso = vi
      .fn()
      .mockResolvedValueOnce({ ...resposta(202), json: async () => ({ _id: 'tarefa-1' }) })
      .mockResolvedValueOnce(resposta(200));
    vi.stubGlobal('fetch', falso);

    const erro = await new GenieAcsHttp()
      .executarTarefa('ONU-1', { name: 'reboot' }, 'reboot')
      .catch((e: unknown) => e);

    expect((erro as FalhaDeIntegracao).tipo).toBe('aparelho_offline');
    const [url, init] = falso.mock.calls[1]! as unknown as [string, RequestInit];
    expect(init.method).toBe('DELETE');
    expect(url).toBe('http://acs.exemplo:7557/tasks/tarefa-1');
  });
});

// ------------------------------------------------------- troca de senha

describe('troca de senha com o ramo do Wi-Fi ainda fora do ACS', () => {
  afterEach(() => vi.restoreAllMocks());

  /** O adaptador com o id da ONU já no cache: a ponte pelo IXC não é o assunto aqui. */
  const montar = (consultas: Record<string, unknown>[][]) => {
    carregarConfig(ENV_MINIMO as unknown as NodeJS.ProcessEnv);
    const http = {
      consultar: vi.fn(async () => consultas.shift() ?? []),
      executarTarefa: vi.fn(async () => undefined),
    };
    const redis = { cliente: { get: async () => 'ONU-1', set: async () => 'OK', del: async () => 1 } };
    const adaptador = new GenieAcsRealNoTr069(
      http as unknown as GenieAcsHttp,
      {} as never,
      {} as never,
      redis as never,
    );
    return { adaptador, http };
  };

  const comSenha = wlan({
    '1': { KeyPassphrase: param('') },
    '5': { KeyPassphrase: param('') },
  });

  it('pede o ramo à ONU e grava nas duas faixas quando o ACS ainda não o tem', async () => {
    // ACS recém-instalado: a árvore tem PPPoE e DeviceInfo, mas nada de Wi-Fi.
    const { adaptador, http } = montar([[{ _id: 'ONU-1' }], [comSenha]]);

    await adaptador.configurarWifi('contrato-1', { senha: 'Girassol#Azul2026' });

    const tarefas = http.executarTarefa.mock.calls.map((c) => (c as unknown[])[1]);
    // Só as instâncias das duas faixas, uma por vez: o ramo inteiro estoura o
    // tempo do NBI numa F670L.
    expect(tarefas.slice(0, 2)).toEqual([
      { name: 'refreshObject', objectName: 'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1' },
      { name: 'refreshObject', objectName: 'InternetGatewayDevice.LANDevice.1.WLANConfiguration.5' },
    ]);
    expect(tarefas[2]).toMatchObject({ name: 'setParameterValues' });
    expect((tarefas[2] as { parameterValues: unknown[] }).parameterValues).toHaveLength(2);
  });

  it('segue na faixa que existe quando a ONU não tem a de 5 GHz', async () => {
    const umaFaixa = wlan({ '1': { KeyPassphrase: param('') } });
    const { adaptador, http } = montar([[{ _id: 'ONU-1' }], [umaFaixa]]);
    http.executarTarefa
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new FalhaDeIntegracao('genieacs', 'recusado', 'HTTP 400 fault 9005'));

    await adaptador.configurarWifi('contrato-1', { senha: 'Girassol#Azul2026' });

    const ultima = http.executarTarefa.mock.calls.at(-1) as unknown[];
    expect(ultima[1]).toMatchObject({ name: 'setParameterValues' });
    expect((ultima[1] as { parameterValues: unknown[] }).parameterValues).toHaveLength(1);
  });

  it('não incomoda a ONU quando o ACS já conhece o ramo', async () => {
    const { adaptador, http } = montar([[comSenha]]);

    await adaptador.configurarWifi('contrato-1', { senha: 'Girassol#Azul2026' });

    expect(http.executarTarefa).toHaveBeenCalledTimes(1);
    expect((http.executarTarefa.mock.calls[0] as unknown[])[1]).toMatchObject({
      name: 'setParameterValues',
    });
  });

  it('recusa sem gravar nada quando nem a ONU mostra onde fica a senha', async () => {
    const { adaptador, http } = montar([[{ _id: 'ONU-1' }], [{ _id: 'ONU-1' }]]);

    const erro = await adaptador
      .configurarWifi('contrato-1', { senha: 'Girassol#Azul2026' })
      .catch((e: unknown) => e);

    expect((erro as FalhaDeIntegracao).tipo).toBe('recusado');
    // Só as leituras das duas faixas; nenhuma tarefa de escrita saiu.
    const nomes = http.executarTarefa.mock.calls.map((c) => ((c as unknown[])[1] as { name: string }).name);
    expect(nomes).toEqual(['refreshObject', 'refreshObject']);
  });

  it('grava nome e senha na mesma tarefa', async () => {
    const comNome = wlan({
      '1': { SSID: param('Star Labs'), KeyPassphrase: param('') },
      '5': { SSID: param('Star Labs 5G'), KeyPassphrase: param('') },
    });
    const { adaptador, http } = montar([[comNome]]);

    const r = await adaptador.configurarWifi('contrato-1', {
      senha: 'Girassol#Azul2026',
      ssid24: 'Casa',
      ssid5: 'Casa 5G',
    });

    expect(http.executarTarefa).toHaveBeenCalledTimes(1);
    const valores = ((http.executarTarefa.mock.calls[0] as unknown[])[1] as {
      parameterValues: [string, string, string][];
    }).parameterValues;
    expect(valores).toContainEqual([
      'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.SSID',
      'Casa',
      'xsd:string',
    ]);
    expect(valores).toContainEqual([
      'InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.SSID',
      'Casa 5G',
      'xsd:string',
    ]);
    expect(valores).toHaveLength(4);
    expect(r.detalhe).toBe('Nome e senha do Wi-Fi trocados.');
  });

  it('lê nome e senha atuais das duas faixas, pedindo o ramo à ONU antes', async () => {
    const atual = wlan({
      '1': { SSID: param('Star Labs'), KeyPassphrase: param('senha-24') },
      '5': { SSID: param('Star Labs 5G'), PreSharedKey: { '1': { KeyPassphrase: param('senha-5') } } },
    });
    const { adaptador, http } = montar([[atual]]);

    const redes = await adaptador.lerWifi('contrato-1');

    // Leitura fresca: o cliente pode ter trocado a senha pelo próprio roteador.
    const nomes = http.executarTarefa.mock.calls.map((c) => ((c as unknown[])[1] as { name: string }).name);
    expect(nomes).toEqual(['refreshObject', 'refreshObject']);
    expect(redes).toEqual([
      { faixa: '2,4 GHz', ssid: 'Star Labs', senha: 'senha-24' },
      { faixa: '5 GHz', ssid: 'Star Labs 5G', senha: 'senha-5' },
    ]);
  });
});

describe('parâmetros de uma mudança de Wi-Fi', () => {
  const arvore = wlan({
    '1': { SSID: param('Star Labs'), KeyPassphrase: param('') },
    '5': { SSID: param('Star Labs 5G', false), KeyPassphrase: param('') },
  });

  it('só o nome da 2,4 GHz: um parâmetro, sem tocar na senha', () => {
    carregarConfig(ENV_MINIMO as unknown as NodeJS.ProcessEnv);
    expect(parametrosDaMudanca(arvore, { ssid24: 'Casa' })).toEqual([
      ['InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.SSID', 'Casa', 'xsd:string'],
    ]);
  });

  it('recusa a mudança inteira quando o nome de uma faixa é somente leitura', () => {
    // Gravar só a 2,4 GHz e dizer "pronto" deixaria o cliente com dois nomes
    // diferentes do que pediu.
    carregarConfig(ENV_MINIMO as unknown as NodeJS.ProcessEnv);
    expect(parametrosDaMudanca(arvore, { ssid24: 'Casa', ssid5: 'Casa 5G' })).toBeNull();
  });
});
