import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { AcaoNoAparelho, WifiAtual } from '@updown/contracts';
import { paraBytes } from '@updown/db';
import type { Ator } from '../comum/contexto';
import { RedisService } from '../comum/redis.service';
import { UnidadeDeTrabalho, type Tx } from '../comum/unidade-de-trabalho';
import { config } from '../config/config';
import { GENIE_ACS } from '../integracoes/integracoes.module';
import { IxcFibra } from '../integracoes/ixc.fibra';
import { FalhaDeIntegracao, type GenieAcsPort, type MudancaDeWifi } from '../integracoes/portas';

const DESCRICAO: Record<string, string> = {
  reboot: 'Reiniciar o aparelho',
  wifi_password: 'Trocar a senha do Wi-Fi',
  wifi_ssid: 'Trocar o nome da rede',
  diagnostico: 'Diagnóstico do aparelho',
};

/**
 * Ações no aparelho do cliente.
 *
 * A chamada ao GenieACS **não acontece aqui** (invariante 4): o caso de uso grava a
 * intenção em `device_actions` e no `outbox`, na mesma transação, e um worker executa.
 * O cliente acompanha pelo WebSocket. Sem isso, o request ficaria preso nos 800 a
 * 2500 ms do aparelho — e travado de vez quando ele não responde.
 */
@Injectable()
export class AparelhoService {
  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly redis: RedisService,
    @Inject(GENIE_ACS) private readonly genieacs: GenieAcsPort,
    private readonly fibra: IxcFibra,
  ) {}

  async status(ator: Ator, contratoId: string) {
    const ixcContractId = await this.exigirContratoDoAtor(ator, contratoId);
    // O disjuntor abre depois de 5 falhas. Sem este catch a tela do cliente levaria
    // um 500 genérico — o aparelho estar fora de alcance não é defeito nosso, é
    // informação.
    const s = await this.genieacs.status(contratoId).catch((erro: unknown) => {
      if (erro instanceof FalhaDeIntegracao) {
        throw new ServiceUnavailableException({ mensagem: erro.mensagemParaOCliente });
      }
      throw erro;
    });
    // Só vale perguntar o motivo a quem está fora do ar — e só o IXC sabe dele (a
    // OLT distingue LOS de falta de energia; o ACS não).
    const motivo =
      s.online || ixcContractId === null ? null : await this.fibra.motivoForaDoAr(ixcContractId);
    return {
      online: s.online,
      situacao: s.online
        ? ('online' as const)
        : motivo === 'sem_sinal' || motivo === 'sem_energia'
          ? motivo
          : ('offline' as const),
      modelo: s.modelo,
      ssid: s.ssid,
      sinalDbm: s.sinalDbm,
      ultimaVezVistoEm: s.ultimaVezVisto.toISOString(),
      // Sempre o aparelho de verdade. O campo fica no contrato porque o APK já
      // instalado exige a chave.
      simulado: false,
    };
  }

  async reiniciar(
    ator: Ator,
    contratoId: string,
    dados: { chamadoId?: string },
    chaveDeIdempotencia: string,
  ): Promise<AcaoNoAparelho> {
    // Rate limit fora da transação: reiniciar derruba a conexão, e 1 por 15 min é o
    // suficiente para quem precisa e pouco para quem está só testando o botão.
    await this.exigirIntervalo(contratoId, 'reboot', config().REBOOT_COOLDOWN_MINUTOS);

    return this.enfileirar(ator, contratoId, {
      acao: 'reboot',
      chamadoId: dados.chamadoId,
      chaveDeIdempotencia,
      // Nada de payload: reiniciar não tem parâmetro.
      hashDoPayload: null,
      resumoParaAuditoria: {},
    });
  }

  /**
   * O Wi-Fi como está agora na ONU, senha inclusive.
   *
   * A senha vem do aparelho e volta para o app sem parar em lugar nenhum
   * (invariante 2). Ler a senha é ação sensível como ler documento desmascarado:
   * fica na auditoria quem leu e quando — nunca o que leu.
   */
  async wifiAtual(ator: Ator, contratoId: string): Promise<WifiAtual> {
    await this.exigirContratoDoAtor(ator, contratoId);
    const redes = await this.genieacs.lerWifi(contratoId).catch((erro: unknown) => {
      if (erro instanceof FalhaDeIntegracao) {
        throw new ServiceUnavailableException({ mensagem: erro.mensagemParaOCliente });
      }
      throw erro;
    });

    await this.uow.executar(ator, (_tx, auditar) =>
      auditar({
        action: 'device.wifi_read',
        entity: 'contract',
        entityId: contratoId,
        after: { faixas: redes.length, com_senha: redes.some((r) => r.senha !== null) },
      }),
    );

    return { redes, simulado: false };
  }

  /** Troca senha, nome das redes, ou os dois — numa tarefa só no aparelho. */
  async trocarSenhaDoWifi(
    ator: Ator,
    contratoId: string,
    dados: { novaSenha?: string; novoSsid24?: string; novoSsid5?: string; chamadoId?: string },
    chaveDeIdempotencia: string,
  ): Promise<AcaoNoAparelho> {
    if (dados.novaSenha !== undefined && !senhaForte(dados.novaSenha)) {
      throw new BadRequestException({
        mensagem: 'Escolha uma senha menos óbvia — esta é fácil de adivinhar.',
      });
    }
    const mudanca: MudancaDeWifi = {
      ...(dados.novaSenha !== undefined ? { senha: dados.novaSenha } : {}),
      ...(dados.novoSsid24 !== undefined ? { ssid24: dados.novoSsid24 } : {}),
      ...(dados.novoSsid5 !== undefined ? { ssid5: dados.novoSsid5 } : {}),
    };
    const payload = JSON.stringify(mudanca);

    // A mudança vai para o Redis com validade curta, e só de lá para o adaptador.
    // A senha NUNCA entra em `device_actions` nem em log (invariante 2): o que fica
    // no banco é o hash do payload, que prova "houve troca", não "qual foi".
    const chaveNoRedis = `wifi:${chaveDeIdempotencia}`;
    await this.redis.cliente.set(chaveNoRedis, payload, 'EX', 300);

    return this.enfileirar(ator, contratoId, {
      acao: mudanca.senha !== undefined ? 'wifi_password' : 'wifi_ssid',
      chamadoId: dados.chamadoId,
      chaveDeIdempotencia,
      hashDoPayload: createHash('sha256').update(payload).digest(),
      // O nome da rede não é segredo (qualquer vizinho vê); a senha, só o tamanho.
      resumoParaAuditoria: {
        ...(mudanca.senha !== undefined ? { caracteres: mudanca.senha.length } : {}),
        ...(mudanca.ssid24 !== undefined ? { ssid_24: mudanca.ssid24 } : {}),
        ...(mudanca.ssid5 !== undefined ? { ssid_5: mudanca.ssid5 } : {}),
      },
      chaveNoRedis,
    });
  }

  private async enfileirar(
    ator: Ator,
    contratoId: string,
    pedido: {
      acao: 'reboot' | 'wifi_password' | 'wifi_ssid';
      chamadoId?: string;
      chaveDeIdempotencia: string;
      hashDoPayload: Buffer | null;
      resumoParaAuditoria: Record<string, unknown>;
      chaveNoRedis?: string;
    },
  ): Promise<AcaoNoAparelho> {
    const acao = await this.uow.executar(ator, async (tx, auditar) => {
      await this.exigirContratoNaTransacao(tx, contratoId);

      // Duplo toque não pode virar dois reboots. A chave é única no banco: se a
      // mesma chegar de novo, devolvemos a ação que já existe.
      const jaExiste = await tx.deviceAction.findUnique({
        where: { idempotencyKey: pedido.chaveDeIdempotencia },
      });
      if (jaExiste) return jaExiste;

      const criada = await tx.deviceAction.create({
        data: {
          contractId: contratoId,
          action: pedido.acao,
          requestedBy: ator.kind === 'staff' ? 'staff' : 'customer',
          actorId: ator.id!,
          idempotencyKey: pedido.chaveDeIdempotencia,
          status: 'queued',
          payloadHash: pedido.hashDoPayload ? paraBytes(pedido.hashDoPayload) : null,
          requestId: null,
        },
      });

      // Outbox na mesma transação: ou a ação existe e foi enfileirada, ou nada
      // aconteceu. Nunca o robô mexe no aparelho de um pedido que deu rollback.
      await tx.outbox.create({
        data: {
          topic: 'aparelho.executar',
          payload: {
            acaoId: criada.id,
            contratoId,
            acao: pedido.acao,
            chamadoId: pedido.chamadoId ?? null,
            chaveNoRedis: pedido.chaveNoRedis ?? null,
          },
          idempotencyKey: `aparelho:${criada.id}`,
        },
      });

      await auditar({
        action: `device.${pedido.acao}`,
        entity: 'device_action',
        entityId: criada.id,
        after: {
          contrato: contratoId,
          acao: pedido.acao,
          chamado: pedido.chamadoId ?? null,
          // A senha não entra aqui. Só o que prova que houve troca.
          ...pedido.resumoParaAuditoria,
          ...(pedido.hashDoPayload
            ? { payload_sha256: pedido.hashDoPayload.toString('hex') }
            : {}),
        },
      });

      return criada;
    });

    return paraResposta(acao);
  }

  async listarDoContrato(ator: Ator, contratoId: string): Promise<AcaoNoAparelho[]> {
    return this.uow.executar(ator, async (tx) => {
      await this.exigirContratoNaTransacao(tx, contratoId);
      const acoes = await tx.deviceAction.findMany({
        where: { contractId: contratoId },
        orderBy: { requestedAt: 'desc' },
        take: 20,
      });
      return acoes.map(paraResposta);
    });
  }

  /**
   * A RLS já filtra por contrato do cliente; esta checagem é a barreira da aplicação.
   * São duas para o mesmo erro, de propósito.
   */
  /** Devolve o id do contrato no IXC (`null` se nunca foi amarrado ao ERP). */
  private async exigirContratoDoAtor(ator: Ator, contratoId: string): Promise<string | null> {
    return this.uow.executar(ator, (tx) => this.exigirContratoNaTransacao(tx, contratoId));
  }

  private async exigirContratoNaTransacao(tx: Tx, contratoId: string): Promise<string | null> {
    const contrato = await tx.contract.findFirst({
      where: { id: contratoId, deletedAt: null },
      select: { id: true, status: true, ixcContractId: true },
    });
    // Contrato de outro cliente devolve 404, não 403: 403 confirmaria que existe.
    if (!contrato) throw new NotFoundException({ mensagem: 'Contrato não encontrado.' });
    if (contrato.status === 'cancelado') {
      throw new ForbiddenException({ mensagem: 'Este contrato está cancelado.' });
    }
    return contrato.ixcContractId === null ? null : String(contrato.ixcContractId);
  }

  private async exigirIntervalo(contratoId: string, acao: string, minutos: number): Promise<void> {
    const chave = `acao:${acao}:${contratoId}`;
    const reservou = await this.redis.cliente.set(chave, '1', 'EX', minutos * 60, 'NX');
    if (reservou !== 'OK') {
      const falta = await this.redis.cliente.ttl(chave);
      throw new BadRequestException({
        mensagem:
          `Você reiniciou o aparelho há pouco. Espere ${Math.ceil(falta / 60)} minuto(s) ` +
          'antes de tentar de novo.',
      });
    }
  }
}

/** Força mínima, conferida de novo aqui: validação no app é conveniência, não garantia. */
function senhaForte(senha: string): boolean {
  if (senha.length < 8) return false;
  if (/^(.)\1+$/.test(senha)) return false;
  return !/^(12345678|123456789|senha|password|qwertyui|11223344)/i.test(senha);
}

function paraResposta(a: {
  id: string;
  action: string;
  status: string;
  requestedAt: Date;
  finishedAt: Date | null;
  errorMessage: string | null;
}): AcaoNoAparelho {
  return {
    id: a.id,
    acao: a.action as AcaoNoAparelho['acao'],
    status: a.status as AcaoNoAparelho['status'],
    descricao: DESCRICAO[a.action] ?? a.action,
    pedidoEm: a.requestedAt.toISOString(),
    concluidoEm: a.finishedAt?.toISOString() ?? null,
    erro: a.errorMessage,
  };
}
