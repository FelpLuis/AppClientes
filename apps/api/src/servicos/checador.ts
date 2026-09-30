import { performance } from 'node:perf_hooks';
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { PainelDeServicos, StatusDeServico } from '@updown/contracts';
import { z } from 'zod';
import { RedisService } from '../comum/redis.service';
import { config } from '../config/config';
import {
  TAMANHO_DO_HISTORICO,
  avaliarChecagens,
  avaliarStatusOficial,
  rodadaSuspeita,
  type Avaliacao,
  type Checagem,
} from './avaliacao';
import { CATALOGO, type ServicoMonitorado } from './catalogo';

export const CHAVE_DO_PAINEL = 'servicos:painel';
const CHAVE_DA_TRAVA = 'servicos:trava';
const chaveDoHistorico = (id: string) => `servicos:historico:${id}`;

const INTERVALO_MS = 60_000;
const TIMEOUT_MS = 6_000;
/** Quem vê o nosso pedido no log do outro lado sabe de onde veio e por quê. */
const USER_AGENT = 'UpDown-Status/1.0 (verificacao de disponibilidade; +https://www.updowntelecom.com.br)';

const statusPage = z.object({ status: z.object({ indicator: z.string() }) });

/**
 * Verifica os serviços da tela "Caiu para todo mundo?" a cada minuto.
 *
 * Roda FORA do ciclo de request (invariante 4): a rota só lê o painel pronto no
 * Redis. Com várias instâncias da API, uma trava de 50 s no Redis faz só uma delas
 * verificar por minuto — dez instâncias não viram dez vezes mais pedidos aos serviços.
 *
 * Desligado em teste (`NODE_ENV=test`) e por `CHECAGEM_DE_SERVICOS=false`: teste que
 * depende do WhatsApp estar no ar é teste que falha sem motivo.
 */
@Injectable()
export class ChecadorDeServicos implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('servicos');
  private timer?: NodeJS.Timeout;
  private primeira?: NodeJS.Timeout;

  constructor(private readonly redis: RedisService) {}

  onModuleInit(): void {
    const c = config();
    if (!c.CHECAGEM_DE_SERVICOS || c.NODE_ENV === 'test') return;
    // A primeira rodada espera a API terminar de subir; as outras, um minuto cada.
    this.primeira = setTimeout(() => void this.rodar(), 5_000);
    this.timer = setInterval(() => void this.rodar(), INTERVALO_MS);
    this.primeira.unref();
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearTimeout(this.primeira);
    clearInterval(this.timer);
  }

  async rodar(): Promise<void> {
    try {
      const pegou = await this.redis.cliente.set(CHAVE_DA_TRAVA, '1', 'EX', 50, 'NX');
      if (pegou !== 'OK') return;

      const agora = new Date().toISOString();
      const porChecagem = CATALOGO.filter((s) => s.verificacao.tipo === 'checagem');
      const porOficial = CATALOGO.filter((s) => s.verificacao.tipo === 'oficial');

      const [checagens, oficiais] = await Promise.all([
        Promise.all(porChecagem.map((s) => this.checar(s.verificacao.url, agora))),
        Promise.all(porOficial.map((s) => this.lerOficial(s.verificacao.url))),
      ]);

      const suspeita = rodadaSuspeita(checagens.map((c) => c.ok));
      if (suspeita) {
        this.logger.warn('quase todas as checagens falharam juntas: rodada descartada (saída do servidor?)');
      } else {
        const gravacao = this.redis.cliente.multi();
        porChecagem.forEach((s, i) => {
          gravacao.lpush(chaveDoHistorico(s.id), JSON.stringify(checagens[i]));
          gravacao.ltrim(chaveDoHistorico(s.id), 0, TAMANHO_DO_HISTORICO - 1);
          gravacao.expire(chaveDoHistorico(s.id), 3600);
        });
        await gravacao.exec();
      }

      const leitura = this.redis.cliente.multi();
      for (const s of porChecagem) leitura.lrange(chaveDoHistorico(s.id), 0, TAMANHO_DO_HISTORICO - 1);
      const historicos = ((await leitura.exec()) ?? []).map(([, valor]) =>
        ((valor as string[] | null) ?? []).map((l) => JSON.parse(l) as Checagem),
      );

      const avaliacoes = new Map<string, Avaliacao>();
      porChecagem.forEach((s, i) => avaliacoes.set(s.id, avaliarChecagens(historicos[i] ?? [])));
      porOficial.forEach((s, i) => avaliacoes.set(s.id, avaliarStatusOficial(s.nome, oficiais[i] ?? null, agora)));

      const painel: PainelDeServicos = {
        servicos: CATALOGO.map((s) => paraStatus(s, avaliacoes.get(s.id))),
        atualizadoEm: agora,
        checagemComProblema: suspeita,
      };
      // 15 min: se o checador parar, o app passa a mostrar "sem dados" em vez de um
      // painel velho com cara de novo.
      await this.redis.cliente.set(CHAVE_DO_PAINEL, JSON.stringify(painel), 'EX', 900);
    } catch (e) {
      this.logger.warn({ erro: (e as Error).message }, 'rodada de verificação falhou');
    }
  }

  /** GET sem seguir redirecionamento: a primeira resposta já diz se está de pé. */
  private async checar(url: string, em: string): Promise<Checagem> {
    const inicio = performance.now();
    try {
      const resposta = await fetch(url, {
        redirect: 'manual',
        headers: { 'user-agent': USER_AGENT },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const ms = Math.round(performance.now() - inicio);
      // Não baixa a página: só a resposta interessa.
      await resposta.body?.cancel().catch(() => undefined);
      return { ok: resposta.status < 500, ms, em };
    } catch {
      return { ok: false, ms: null, em };
    }
  }

  /** O `indicator` do Statuspage (`none`, `minor`, `major`, `critical`), ou `null`. */
  private async lerOficial(url: string): Promise<string | null> {
    try {
      const resposta = await fetch(url, {
        headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!resposta.ok) return null;
      const lido = statusPage.safeParse(await resposta.json());
      return lido.success ? lido.data.status.indicator : null;
    } catch {
      return null;
    }
  }
}

export function paraStatus(s: ServicoMonitorado, a: Avaliacao | undefined): StatusDeServico {
  return {
    id: s.id,
    nome: s.nome,
    fonte: s.verificacao.tipo,
    situacao: a?.situacao ?? 'sem_dados',
    detalhe: a?.detalhe ?? 'Ainda não verificamos este serviço.',
    latenciaMs: a?.latenciaMs ?? null,
    verificadoEm: a?.verificadoEm ?? null,
  };
}
