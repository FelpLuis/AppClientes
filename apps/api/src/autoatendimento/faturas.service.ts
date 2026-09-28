import { randomBytes } from 'node:crypto';
import {
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { LinkDoBoleto, ListaDeFaturas, PixDaFatura } from '@updown/contracts';
import type { Ator } from '../comum/contexto';
import { RedisService } from '../comum/redis.service';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';
import { config } from '../config/config';
import { IXC } from '../integracoes/integracoes.module';
import { FalhaDeIntegracao, FaturaDeOutroContrato, type IxcPort } from '../integracoes/portas';

/** Quanto vale o link do PDF. O bastante para o navegador abrir; curto se vazar. */
const VALIDADE_DO_LINK_SEGUNDOS = 300;

/**
 * Faturas, 2ª via do boleto e PIX (§4.4).
 *
 * Tudo lido no IXC na hora — nada disto é guardado aqui. É chamada externa dentro do
 * request, na mesma exceção consciente ao §3.3 do login e do status do aparelho: o
 * cliente está na tela esperando o boleto para pagar.
 */
@Injectable()
export class FaturasService {
  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly redis: RedisService,
    @Inject(IXC) private readonly ixc: IxcPort,
  ) {}

  async listar(ator: Ator, contratoId: string): Promise<ListaDeFaturas> {
    await this.exigirContrato(ator, contratoId);
    const faturas = await this.ixc.faturas(contratoId).catch(traduzir);
    return { faturas, simulado: false };
  }

  /**
   * Link curto para o PDF. O código aleatório no Redis aponta para contrato e fatura
   * — o dono do contrato já foi conferido aqui, e o dono da fatura é conferido no
   * download, pelo adaptador. A URL não carrega documento, nome nem contrato.
   */
  async linkDoBoleto(ator: Ator, contratoId: string, faturaId: string): Promise<LinkDoBoleto> {
    await this.exigirContrato(ator, contratoId);
    const codigo = randomBytes(24).toString('base64url');
    await this.redis.cliente.set(
      chaveDoLink(codigo),
      JSON.stringify({ contratoId, faturaId }),
      'EX',
      VALIDADE_DO_LINK_SEGUNDOS,
    );
    const base = config().APP_URL.replace(/\/+$/, '');
    return { url: `${base}/boletos/${codigo}`, expiraEmSegundos: VALIDADE_DO_LINK_SEGUNDOS };
  }

  /** O PDF por trás do link. Rota pública: quem autentica é o código. */
  async pdfDoLink(codigo: string): Promise<Buffer> {
    const guardado = /^[\w-]{20,64}$/.test(codigo)
      ? await this.redis.cliente.get(chaveDoLink(codigo))
      : null;
    if (!guardado) {
      throw new NotFoundException({
        mensagem: 'Este link do boleto expirou. Volte ao app e toque em "Ver boleto" de novo.',
      });
    }
    const { contratoId, faturaId } = JSON.parse(guardado) as { contratoId: string; faturaId: string };
    return this.ixc.boletoPdf(contratoId, faturaId).catch(traduzir);
  }

  async pix(ator: Ator, contratoId: string, faturaId: string): Promise<PixDaFatura> {
    await this.exigirContrato(ator, contratoId);
    const pix = await this.ixc.pix(contratoId, faturaId).catch(traduzir);
    return { ...pix, simulado: false };
  }

  private async exigirContrato(ator: Ator, contratoId: string): Promise<void> {
    // A RLS já esconde contrato de outro cliente; aqui ele vira 404, não 403 — 403
    // confirmaria que existe.
    const existe = await this.uow.executar(ator, (tx) =>
      tx.contract.findFirst({ where: { id: contratoId, deletedAt: null }, select: { id: true } }),
    );
    if (!existe) throw new NotFoundException({ mensagem: 'Contrato não encontrado.' });
  }
}

const chaveDoLink = (codigo: string) => `boleto:link:${codigo}`;

function traduzir(erro: unknown): never {
  if (erro instanceof FaturaDeOutroContrato) {
    throw new NotFoundException({ mensagem: 'Fatura não encontrada.' });
  }
  if (erro instanceof FalhaDeIntegracao) {
    throw new ServiceUnavailableException({ mensagem: erro.mensagemParaOCliente });
  }
  throw erro;
}
