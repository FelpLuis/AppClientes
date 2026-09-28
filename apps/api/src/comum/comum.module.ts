import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { RedisService } from './redis.service';
import { SessoesDeAtendente } from './sessoes-de-atendente';
import { UnidadeDeTrabalho } from './unidade-de-trabalho';

/**
 * Global de proposito: banco, Redis e a unidade de trabalho sao infraestrutura que
 * todo modulo de negocio usa. Declarar em cada um so geraria ruido.
 */
@Global()
@Module({
  providers: [PrismaService, RedisService, SessoesDeAtendente, UnidadeDeTrabalho],
  exports: [PrismaService, RedisService, SessoesDeAtendente, UnidadeDeTrabalho],
})
export class ComumModule {}
