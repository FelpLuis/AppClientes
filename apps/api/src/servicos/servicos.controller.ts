import { Controller, Get, Header } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { painelDeServicos, type PainelDeServicos } from '@updown/contracts';
import { RedisService } from '../comum/redis.service';
import { LimiteDeTaxa } from '../comum/limite-de-taxa';
import { SoCliente } from '../comum/papel.guard';
import { CATALOGO } from './catalogo';
import { CHAVE_DO_PAINEL, paraStatus } from './checador';

@ApiTags('servicos')
@Controller('services')
export class ServicosController {
  constructor(private readonly redis: RedisService) {}

  /**
   * Só lê o painel que o checador deixou no Redis — nenhuma chamada externa aqui
   * (invariante 4). Sem painel (checador parado ou recém-ligado), devolve a lista com
   * "sem dados": a tela continua útil, com os links para as reclamações.
   */
  @Get('status')
  @SoCliente()
  @Header('Cache-Control', 'no-store')
  @LimiteDeTaxa({ limite: 240, janelaSegundos: 3600 })
  @ApiOperation({ summary: 'Status dos apps mais usados (WhatsApp, Instagram...), visto da rede da UpDown' })
  async status(): Promise<PainelDeServicos> {
    const bruto = await this.redis.cliente.get(CHAVE_DO_PAINEL).catch(() => null);
    if (bruto) {
      const lido = painelDeServicos.safeParse(JSON.parse(bruto));
      if (lido.success) return lido.data;
    }
    return {
      servicos: CATALOGO.map((s) => paraStatus(s, undefined)),
      atualizadoEm: null,
      checagemComProblema: false,
    };
  }
}
