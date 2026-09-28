import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ATOR_SISTEMA } from '../comum/contexto';
import { RedisService } from '../comum/redis.service';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';
import { config } from '../config/config';
import { Disjuntor } from './disjuntor';
import { GenieAcsHttp, type AparelhoNoAcs } from './genieacs.http';
import { IxcHttp } from './ixc.http';
import {
  detalheDaMudancaDeWifi,
  FalhaDeIntegracao,
  type GenieAcsPort,
  type MudancaDeWifi,
  type RedeWifiNoAparelho,
  type ResultadoDeTarefa,
  type StatusDoAparelho,
} from './portas';

/** O que o `radusuarios` do IXC devolve e nos interessa. Tudo chega como texto. */
interface RadUsuarioNoIxc {
  id?: string;
  id_contrato?: string;
  login?: string;
  ativo?: string;
}

const texto = (v: unknown): string => String(v ?? '').trim();

/**
 * GenieACS de verdade, por TR-069.
 *
 * Implementação única da `GenieAcsPort`. O domínio não muda uma
 * linha: é a mesma `GenieAcsPort`, e era para isso que ela existia.
 *
 * ---
 *
 * **O problema que este adaptador resolve primeiro é de identidade.** O nosso
 * domínio fala em contrato; o GenieACS fala em aparelho, e não conhece contrato
 * nenhum. `contracts` também não guarda serial, MAC nem login — então a ponte é:
 *
 * ```
 * contratoId (nosso uuid)
 *   → contracts.ixc_contract_id        (banco)
 *   → radusuarios.login                (IXC, por id_contrato)
 *   → _id do aparelho                  (GenieACS, por WANPPPConnection.Username)
 * ```
 *
 * Três saltos é muito para repetir a cada toque de botão, então o último resultado
 * fica no Redis por uma hora. Traduzir o nosso id para o id deles é exatamente o
 * trabalho de um adaptador — é por isso que ele pode encostar no banco sem que
 * `AparelhoService` saiba disso.
 *
 * **Por que a busca tenta vários caminhos.** O índice do PPPoE na árvore TR-069 não
 * é padronizado na prática: `WANConnectionDevice.1.WANPPPConnection.1` cobre a
 * maioria, mas firmware que empilha uma conexão de voz antes da de dados usa `.2`,
 * e aparelho novo já responde em TR-181 (`Device.PPP.Interface.1`). Fixar um só
 * caminho é combinar de funcionar em parte da base e falhar no resto sem avisar.
 *
 * **O caminho definitivo é outro, e está anotado:** marcar o aparelho no GenieACS
 * com o id do contrato (uma tag) na hora do provisionamento, e buscar pela tag.
 * Aí a ponte vira um salto só e para de depender do IXC. Isso exige mexer no
 * provisionamento do provedor, que não é decisão desta camada.
 * TODO(negócio): avaliar a tag por contrato com quem cuida do provisionamento.
 */
@Injectable()
export class GenieAcsRealNoTr069 implements GenieAcsPort {
  private readonly logger = new Logger('genieacs-tr069');
  private readonly disjuntor = new Disjuntor('genieacs');

  constructor(
    private readonly http: GenieAcsHttp,
    private readonly ixc: IxcHttp,
    private readonly uow: UnidadeDeTrabalho,
    private readonly redis: RedisService,
  ) {}

  async status(contratoId: string): Promise<StatusDoAparelho> {
    return this.disjuntor.executar('status', async () => {
      const id = await this.acharAparelho(contratoId);
      const [aparelho] = await this.http.consultar({ _id: id }, PROJECAO_DO_STATUS);

      if (!aparelho) {
        // O mapa do Redis aponta para um aparelho que o ACS não tem mais — ONU
        // trocada, por exemplo. Esquecer o mapa faz a próxima tentativa refazer a
        // busca em vez de bater na mesma porta fechada pela hora seguinte.
        await this.esquecerAparelho(contratoId);
        throw new FalhaDeIntegracao(
          'genieacs',
          'aparelho_desconhecido',
          'aparelho sumiu do ACS entre a busca e a consulta',
        );
      }

      const ultimaVezVisto = dataDe(aparelho._lastInform);
      const limite = config().GENIEACS_OFFLINE_APOS_MINUTOS * 60_000;

      return {
        // O GenieACS não guarda "online": guarda quando o aparelho falou por último.
        online: Date.now() - ultimaVezVisto.getTime() < limite,
        modelo: modeloDe(aparelho),
        ultimaVezVisto,
        sinalDbm: sinalDe(aparelho),
        ssid: primeiroValor(aparelho, CAMINHOS_DE_SSID),
      };
    });
  }

  async reiniciar(contratoId: string): Promise<ResultadoDeTarefa> {
    return this.disjuntor.executar('reboot', async () => {
      const id = await this.acharAparelho(contratoId);
      await this.http.executarTarefa(id, { name: 'reboot' }, 'reboot');

      this.logger.log({ contrato: contratoId }, 'reboot enviado ao aparelho');
      return {
        tarefaId: randomUUID(),
        aceita: true,
        detalhe: 'Reinício enviado ao aparelho.',
      };
    });
  }

  /**
   * As duas redes principais como estão agora, lidas na ONU na hora.
   *
   * Pede o ramo ao aparelho antes de ler: o ACS guarda o que leu da última vez, e
   * o cliente pode ter trocado a senha pelo próprio roteador desde então. Mostrar
   * a senha velha como atual é pior que não mostrar.
   *
   * A senha volta para quem chamou e não entra em log (invariante 2).
   */
  async lerWifi(contratoId: string): Promise<RedeWifiNoAparelho[]> {
    const id = await this.disjuntor.executar('wifi', () => this.acharAparelho(contratoId));
    await this.lerRamosNaOnu(id);
    const aparelho = await this.disjuntor.executar('wifi', () => this.arvoreDoWifi(contratoId, id));

    return faixasConfiguradas().flatMap(({ faixa, instancia }) => {
      const base = `${RAMO_DO_WIFI_TR098}.${instancia}`;
      if (!no(aparelho, base)) return [];
      return [
        {
          faixa,
          ssid: valorEm(aparelho, `${base}.SSID`),
          senha:
            valorEm(aparelho, `${base}.KeyPassphrase`) ??
            valorEm(aparelho, `${base}.PreSharedKey.1.KeyPassphrase`),
        },
      ];
    });
  }

  /**
   * Troca senha e/ou nome das redes.
   *
   * **Os parâmetros são descobertos, não adivinhados.** Mesmo só com ZTE, a senha
   * não mora no mesmo lugar em todo firmware: `KeyPassphrase` direto na
   * WLANConfiguration, `PreSharedKey.1.KeyPassphrase` ou as duas. O GenieACS recusa
   * a tarefa inteira quando um parâmetro não existe no aparelho, então fixar uma
   * lista falharia na primeira ONU com firmware diferente. Aqui a árvore do aparelho
   * é lida antes, e só os caminhos que existem e aceitam escrita entram na tarefa.
   *
   * Só uma tarefa, com tudo dentro: duas tarefas poderiam deixar o aparelho com
   * senha nova em 2,4 GHz e velha em 5 GHz, ou com nome novo e senha velha — pior
   * que não ter trocado nada.
   */
  async configurarWifi(contratoId: string, mudanca: MudancaDeWifi): Promise<ResultadoDeTarefa> {
    // Um passo por vez no disjuntor: cada um cabe nos 10 s dele, mas ler o ramo do
    // Wi-Fi na ONU e depois gravar, somados, podem não caber.
    const id = await this.disjuntor.executar('wifi', () => this.acharAparelho(contratoId));
    let valores = await this.disjuntor.executar('wifi', async () =>
      parametrosDaMudanca(await this.arvoreDoWifi(contratoId, id), mudanca),
    );

    if (!valores) {
      // O ACS só sabe da árvore o que alguém já pediu ao aparelho, e o preset de
      // leitura deixa o Wi-Fi de fora de propósito (é caro para a frota toda).
      // Num ACS novo, ou numa ONU recém-chegada, o ramo simplesmente não existe
      // ainda — então pedimos à ONU, só este ramo, e olhamos de novo.
      this.logger.log({ contrato: contratoId }, 'ramo do Wi-Fi ausente no ACS: lendo na ONU');
      await this.lerRamosNaOnu(id);
      valores = await this.disjuntor.executar('wifi', async () =>
        parametrosDaMudanca(await this.arvoreDoWifi(contratoId, id), mudanca),
      );
    }

    if (!valores) {
      // Recusar aqui é melhor que mandar uma tarefa pela metade, que o ACS aceitaria
      // com 200 e o cliente leria como "pronto".
      this.logger.error(
        { contrato: contratoId },
        'parametro do Wi-Fi pedido nao encontrado na arvore do aparelho',
      );
      throw new FalhaDeIntegracao(
        'genieacs',
        'recusado',
        'aparelho nao expoe o parametro do Wi-Fi pedido',
      );
    }

    const parametros = valores;
    return this.disjuntor.executar('wifi', async () => {
      await this.http.executarTarefa(
        id,
        {
          name: 'setParameterValues',
          // A senha está nesta tarefa e em mais nenhum lugar. Nada de `logger.debug`
          // com a tarefa montada (invariante 2).
          parameterValues: parametros,
        },
        'wifi',
      );

      // Quantos parâmetros e o que mudou, nunca quais valores.
      this.logger.log(
        {
          contrato: contratoId,
          parametros: parametros.length,
          senha: mudanca.senha !== undefined,
          nome: mudanca.ssid24 !== undefined || mudanca.ssid5 !== undefined,
        },
        'Wi-Fi alterado',
      );

      return { tarefaId: randomUUID(), aceita: true, detalhe: detalheDaMudancaDeWifi(mudanca) };
    });
  }

  /**
   * Pede à ONU as instâncias configuradas, uma por vez. O ramo inteiro de uma F670L
   * (8 instâncias) passou de 6 s na primeira leitura, medido em 23/09/2026 — o NBI
   * desiste antes e devolve 202. Uma instância leva de 0,5 a 1,5 s.
   */
  private async lerRamosNaOnu(id: string): Promise<void> {
    for (const instancia of config().GENIEACS_WLAN_INSTANCIAS) {
      await this.disjuntor
        .executar('wifi', () =>
          this.http.executarTarefa(
            id,
            { name: 'refreshObject', objectName: `${RAMO_DO_WIFI_TR098}.${instancia}` },
            'wifi-leitura',
          ),
        )
        .catch((erro: unknown) => {
          // ONU de uma faixa só não tem a instância 5, e o aparelho responde com
          // falha. Isso não impede o resto na faixa que existe.
          if (erro instanceof FalhaDeIntegracao && erro.tipo === 'recusado') return;
          throw erro;
        });
    }
  }

  /** O ramo do Wi-Fi como o ACS o conhece hoje. */
  private async arvoreDoWifi(contratoId: string, id: string): Promise<AparelhoNoAcs> {
    const [aparelho] = await this.http.consultar({ _id: id }, PROJECAO_DO_WIFI);
    if (!aparelho) {
      await this.esquecerAparelho(contratoId);
      throw new FalhaDeIntegracao(
        'genieacs',
        'aparelho_desconhecido',
        'aparelho sumiu do ACS entre a busca e a consulta',
      );
    }
    return aparelho;
  }

  // ------------------------------------------------------------ identidade

  private chaveDoCache(contratoId: string): string {
    return `acs:aparelho:${contratoId}`;
  }

  private async esquecerAparelho(contratoId: string): Promise<void> {
    await this.redis.cliente.del(this.chaveDoCache(contratoId)).catch(() => 0);
  }

  /** `_id` do aparelho no GenieACS, do cache ou refazendo a ponte inteira. */
  private async acharAparelho(contratoId: string): Promise<string> {
    const chave = this.chaveDoCache(contratoId);
    // Redis fora do ar não pode derrubar a troca de senha: o cache é atalho, não
    // fonte. Sem ele a ponte é refeita, que é mais lento e continua correto.
    const guardado = await this.redis.cliente.get(chave).catch(() => null);
    if (guardado) return guardado;

    const login = await this.loginPppoeDoContrato(contratoId);
    const id = await this.idNoAcsPorLogin(login);

    const segundos = config().GENIEACS_CACHE_SEGUNDOS;
    if (segundos > 0) await this.redis.cliente.set(chave, id, 'EX', segundos).catch(() => null);
    return id;
  }

  /** `contracts.ixc_contract_id` → `radusuarios.login`. */
  private async loginPppoeDoContrato(contratoId: string): Promise<string> {
    const ixcContractId = await this.uow.executar(ATOR_SISTEMA, async (tx) => {
      const contrato = await tx.contract.findFirst({
        where: { id: contratoId, deletedAt: null },
        select: { ixcContractId: true },
      });
      return contrato?.ixcContractId ?? null;
    });

    if (ixcContractId === null) {
      // Contrato que existe no app mas nunca foi amarrado ao ERP. É defeito de
      // sincronização, não do cliente — e o cliente não tem o que fazer com isso.
      this.logger.error({ contrato: contratoId }, 'contrato sem ixc_contract_id');
      throw new FalhaDeIntegracao(
        'genieacs',
        'aparelho_desconhecido',
        'contrato sem vinculo com o IXC',
      );
    }

    const { registros } = await this.ixc.listar<RadUsuarioNoIxc>({
      tabela: 'radusuarios',
      campo: 'id_contrato',
      valor: String(ixcContractId),
      porPagina: 20,
    });

    // Contrato com mais de um login (troca de plano que deixou o antigo para trás)
    // é comum: o ativo é o que está no ar. Sem nenhum ativo, o primeiro serve —
    // errar aqui vira "não achamos seu aparelho", não ação no aparelho errado,
    // porque o login ainda precisa casar com um aparelho no ACS.
    const escolhido =
      registros.find((r) => texto(r.ativo).toUpperCase() === 'S' && texto(r.login)) ??
      registros.find((r) => texto(r.login));

    const login = texto(escolhido?.login);
    if (!login) {
      this.logger.error({ contrato: contratoId }, 'contrato sem login PPPoE no IXC');
      throw new FalhaDeIntegracao(
        'genieacs',
        'aparelho_desconhecido',
        'contrato sem login PPPoE no IXC',
      );
    }
    return login;
  }

  /** Login PPPoE → `_id` do aparelho, tentando os caminhos que a base usa. */
  private async idNoAcsPorLogin(login: string): Promise<string> {
    const aparelhos = await this.http.consultar(
      { $or: CAMINHOS_DE_PPPOE.map((caminho) => ({ [`${caminho}._value`]: login })) },
      ['_id'],
    );

    if (aparelhos.length === 0) {
      // Sem `login` no log: ele identifica o assinante.
      this.logger.warn('nenhum aparelho no ACS para o login do contrato');
      throw new FalhaDeIntegracao(
        'genieacs',
        'aparelho_desconhecido',
        'nenhum aparelho no ACS com este login PPPoE',
      );
    }

    if (aparelhos.length > 1) {
      // Dois aparelhos com o mesmo PPPoE é a ONU antiga que ficou no cadastro. Agir
      // na errada derruba a internet de quem não pediu nada, então ninguém age.
      this.logger.error(
        { quantidade: aparelhos.length },
        'mais de um aparelho no ACS para o mesmo login PPPoE',
      );
      throw new FalhaDeIntegracao(
        'genieacs',
        'aparelho_desconhecido',
        'mais de um aparelho no ACS com este login PPPoE',
      );
    }

    return texto(aparelhos[0]!._id);
  }
}

// ------------------------------------------------------------------ árvore

/**
 * Caminhos do login PPPoE, no layout das ONUs ZTE — a única marca da base.
 *
 * A ZTE tem um `WANDevice` só (a porta PON), mas cria um `WANConnectionDevice` por
 * serviço: gerência TR-069, internet, voz e IPTV, cada um com a sua VLAN. Qual
 * índice fica com a internet depende da ordem em que o provisionamento criou as
 * WANs, e não é raro ela estar na 3 ou na 4. Por isso a busca varre de 1 a 8 — é
 * um `$or` só, e um índice a mais custa nada perto de um cliente que "não tem
 * aparelho" porque a WAN dele nasceu em outra posição.
 */
const CAMINHOS_DE_PPPOE: string[] = [
  ...[1, 2, 3, 4, 5, 6, 7, 8].flatMap((conexao) =>
    [1, 2].map(
      (ppp) =>
        `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.${conexao}.WANPPPConnection.${ppp}.Username`,
    ),
  ),
  // TR-181, caso algum modelo novo da ZTE entre na base respondendo nele.
  'Device.PPP.Interface.1.Username',
];

const CAMINHOS_DE_SSID = [
  'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.SSID',
  'Device.WiFi.SSID.1.SSID',
];

const PROJECAO_DO_STATUS = [
  '_lastInform',
  '_deviceId',
  ...CAMINHOS_DE_SSID,
  // O caminho do sinal é configurável e pode ser qualquer um: pedir o ramo inteiro
  // da WAN é mais barato que uma projeção por fabricante.
  'InternetGatewayDevice.WANDevice.1',
  'Device.Optical',
];

/**
 * A projeção do Wi-Fi traz o ramo inteiro de propósito: é dele que sai a descoberta
 * de qual parâmetro de senha este aparelho tem. Pedir campo a campo exigiria saber
 * a resposta antes de perguntar.
 */
/**
 * O ramo que se pede à ONU quando o ACS ainda não o tem. Só TR-098: o parque é
 * 100% ZTE nesse modelo, e pedir `Device.*` a um aparelho TR-098 faz ele rodar em
 * falso até estourar o limite de 255 RPCs da sessão.
 */
const RAMO_DO_WIFI_TR098 = 'InternetGatewayDevice.LANDevice.1.WLANConfiguration';

const PROJECAO_DO_WIFI = [
  '_deviceId',
  'InternetGatewayDevice.LANDevice.1.WLANConfiguration',
  'Device.WiFi.AccessPoint',
];

/**
 * Parâmetros que recebem a senha do Wi-Fi: `KeyPassphrase`, com ou sem o prefixo
 * do fabricante. O da ZTE é `X_ZTE-COM_` — com hífen, que um `[A-Z0-9_]` deixaria
 * de fora sem avisar.
 *
 * **`PreSharedKey` fica de fora como parâmetro, de propósito.** Em TR-098 e TR-181
 * ele é a chave WPA já derivada: 64 dígitos hexadecimais, não a frase que o cliente
 * digitou. Mandar a frase para lá faz o aparelho recusar o valor (falha 9007), e o
 * GenieACS recusa a tarefa inteira junto — as duas faixas ficam com a senha velha.
 * O aparelho deriva a chave sozinho a partir da `KeyPassphrase`.
 */
const NOMES_DE_SENHA = /^(X_[A-Za-z0-9_-]+_)?KeyPassphrase$/;

/** Ramos que podem ter a senha dentro: `PreSharedKey.{i}.KeyPassphrase`. */
const RAMOS_DA_SENHA = /^(PreSharedKey|\d+)$/;

/**
 * Anda na árvore TR-069 por caminho de pontos.
 *
 * O GenieACS devolve cada parâmetro como `{_value, _timestamp, _writable}` aninhado
 * pelos segmentos do caminho — `SSID` não é uma string, é um objeto com `_value`
 * dentro.
 */
function no(aparelho: AparelhoNoAcs, caminho: string): Record<string, unknown> | undefined {
  let atual: unknown = aparelho;
  for (const parte of caminho.split('.')) {
    if (typeof atual !== 'object' || atual === null) return undefined;
    atual = (atual as Record<string, unknown>)[parte];
  }
  return typeof atual === 'object' && atual !== null ? (atual as Record<string, unknown>) : undefined;
}

function valorEm(aparelho: AparelhoNoAcs, caminho: string): string | null {
  const alvo = no(aparelho, caminho);
  const valor = alvo?._value;
  return valor === undefined || valor === null || valor === '' ? null : String(valor);
}

function primeiroValor(aparelho: AparelhoNoAcs, caminhos: string[]): string | null {
  for (const caminho of caminhos) {
    const valor = valorEm(aparelho, caminho);
    if (valor !== null) return valor;
  }
  return null;
}

/**
 * `_lastInform` em `Date`, sempre válida.
 *
 * Aparelho recém-cadastrado que ainda não informou não tem o campo, e firmware
 * existe que manda data ilegível. `new Date(...)` devolve `Invalid Date` nos dois
 * casos, e quem chama faz `.toISOString()` nela — que lança `RangeError` e derruba
 * a tela inteira do autoatendimento por causa de um campo vazio. A época serve: ela
 * significa "faz muito tempo", que é a leitura certa de "nunca informou".
 */
function dataDe(valor: unknown): Date {
  const data = new Date(texto(valor));
  return Number.isNaN(data.getTime()) ? new Date(0) : data;
}

function modeloDe(aparelho: AparelhoNoAcs): string {
  const id = aparelho._deviceId as Record<string, unknown> | undefined;
  const fabricante = texto(id?._Manufacturer);
  const produto = texto(id?._ProductClass);
  return [fabricante, produto].filter(Boolean).join(' ') || 'Aparelho';
}

/**
 * Sinal óptico da ONU, quando alguém já confirmou o caminho nesta base.
 *
 * **Desligado por padrão, e é de propósito.** Cada fabricante guarda a potência de
 * recepção num caminho próprio e numa unidade própria — dBm, décimos de dBm,
 * centésimos. Chutar a unidade mostra ao cliente um número errado com cara de
 * certo, que é pior que não mostrar número nenhum. Preencha `GENIEACS_CAMINHO_SINAL`
 * e `GENIEACS_SINAL_DIVISOR` depois de conferir num aparelho de verdade.
 * TODO(negócio): confirmar o caminho e a unidade com quem opera a OLT.
 */
function sinalDe(aparelho: AparelhoNoAcs): number | null {
  const caminho = config().GENIEACS_CAMINHO_SINAL;
  if (!caminho) return null;

  const bruto = valorEm(aparelho, caminho);
  if (bruto === null) return null;

  const numero = Number(bruto);
  if (!Number.isFinite(numero)) return null;

  const divisor = config().GENIEACS_SINAL_DIVISOR;
  return Math.round((numero / divisor) * 10) / 10;
}

/**
 * Os caminhos de senha que ESTE aparelho tem, nas faixas configuradas.
 *
 * Só entra o que existe na árvore e não está marcado como somente leitura. Um
 * parâmetro inexistente faz o GenieACS recusar a tarefa inteira — e com ela a
 * faixa que teria funcionado.
 *
 * As instâncias entram por parâmetro, e não por `config()`, porque esta é a função
 * que decide em quais redes a senha do cliente vai cair: ela precisa de teste
 * próprio, e teste que depende do ambiente inteiro não se escreve.
 */
export function caminhosDaSenha(
  aparelho: AparelhoNoAcs,
  instanciasTr098: readonly string[],
  instanciasTr181: readonly string[],
): string[] {
  const achados: string[] = [];

  // TR-098: as instâncias de WLANConfiguration das duas faixas. O padrão `1,5`
  // vem da ZTE de banda dupla (1 a 4 em 2,4 GHz, 5 a 8 em 5 GHz); só as
  // primeiras de cada faixa são a rede principal, e as outras são as de convidado,
  // que o cliente não pediu para mexer.
  for (const instancia of instanciasTr098) {
    achados.push(
      ...escreviveisAbaixo(aparelho, `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${instancia}`),
    );
  }

  // TR-181: cada AccessPoint tem o seu ramo de segurança.
  for (const instancia of instanciasTr181) {
    achados.push(...escreviveisAbaixo(aparelho, `Device.WiFi.AccessPoint.${instancia}.Security`));
  }

  return [...new Set(achados)];
}

/**
 * Parâmetros de senha graváveis debaixo de um ramo, incluindo os de dentro de
 * `PreSharedKey.{i}`, onde metade dos aparelhos guarda a senha de verdade.
 */
function escreviveisAbaixo(aparelho: AparelhoNoAcs, raiz: string): string[] {
  const ramo = no(aparelho, raiz);
  if (!ramo) return [];

  const achados: string[] = [];

  const colher = (prefixo: string, alvo: Record<string, unknown>): void => {
    for (const [nome, valor] of Object.entries(alvo)) {
      // `_value`, `_timestamp`, `_object`… são metadados do GenieACS, não filhos.
      if (nome.startsWith('_')) continue;
      if (typeof valor !== 'object' || valor === null) continue;
      const filho = valor as Record<string, unknown>;

      // **Quem decide se é parâmetro ou ramo é a forma, não o nome.** `PreSharedKey`
      // é as duas coisas: em TR-098 é o container de `PreSharedKey.{i}`, e dentro
      // dele mora um parâmetro com o mesmo nome. Só a presença de `_value` separa.
      if ('_value' in filho) {
        // `_writable === false` é resposta; ausente é "o ACS não disse", e aí
        // tentar é melhor que desistir — o pior caso é o ACS recusar a tarefa.
        if (NOMES_DE_SENHA.test(nome) && filho._writable !== false) {
          achados.push(`${prefixo}${nome}`);
        }
        continue;
      }

      // `PreSharedKey.1.KeyPassphrase` mora dois níveis abaixo. A recursão é rasa
      // de propósito: só o ramo da senha e as instâncias dele, nunca a árvore toda.
      if (RAMOS_DA_SENHA.test(nome)) {
        colher(`${prefixo}${nome}.`, filho);
      }
    }
  };

  colher(`${raiz}.`, ramo);
  return achados;
}

/**
 * As faixas das instâncias configuradas: a primeira é a de 2,4 GHz e a segunda a de
 * 5 GHz (`GENIEACS_WLAN_INSTANCIAS=1,5` na ZTE de banda dupla).
 */
function faixasConfiguradas(): { faixa: RedeWifiNoAparelho['faixa']; instancia: string }[] {
  return config()
    .GENIEACS_WLAN_INSTANCIAS.slice(0, 2)
    .map((instancia, i) => ({ faixa: i === 0 ? '2,4 GHz' : '5 GHz', instancia }));
}

/**
 * Os parâmetros que a mudança grava neste aparelho, ou `null` quando falta algum na
 * árvore — e aí quem chama pede o ramo à ONU e tenta de novo. Tudo ou nada: gravar
 * só parte do que o cliente pediu e dizer "pronto" é o defeito que este adaptador
 * existe para não repetir.
 */
export function parametrosDaMudanca(
  aparelho: AparelhoNoAcs,
  mudanca: MudancaDeWifi,
): [string, string, string][] | null {
  const valores: [string, string, string][] = [];

  if (mudanca.senha !== undefined) {
    const caminhos = caminhosDaSenha(
      aparelho,
      config().GENIEACS_WLAN_INSTANCIAS,
      config().GENIEACS_WIFI_ACCESSPOINTS,
    );
    if (caminhos.length === 0) return null;
    for (const caminho of caminhos) valores.push([caminho, mudanca.senha, 'xsd:string']);
  }

  for (const { faixa, instancia } of faixasConfiguradas()) {
    const novo = faixa === '2,4 GHz' ? mudanca.ssid24 : mudanca.ssid5;
    if (novo === undefined) continue;
    const caminho = `${RAMO_DO_WIFI_TR098}.${instancia}.SSID`;
    const ssid = no(aparelho, caminho);
    if (!ssid || !('_value' in ssid) || ssid._writable === false) return null;
    valores.push([caminho, novo, 'xsd:string']);
  }

  return valores.length > 0 ? valores : null;
}
