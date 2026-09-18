import { Injectable, type ArgumentMetadata, type PipeTransform } from '@nestjs/common';
import type { ZodSchema } from 'zod';

/**
 * Validacao de entrada com Zod.
 *
 * Uma pilha de validacao so, nao duas: `packages/contracts` ja define os schemas em
 * Zod, e o mesmo schema vale para a API, o console e o app. Usar class-validator
 * aqui significaria manter a mesma regra escrita em dois lugares, que e como as
 * duas acabam divergindo.
 *
 * O ZodError sobe e o FiltroDeExcecao traduz para o envelope de erro em portugues,
 * devolvendo o NOME do campo e o problema — nunca o valor enviado, que pode ser
 * justamente o documento do cliente.
 *
 *   @UsePipes(new PipeZod(abrirChamado))
 *   criar(@Body() corpo: AbrirChamado) { ... }
 */
@Injectable()
export class PipeZod<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodSchema<T>) {}

  transform(valor: unknown, _metadata: ArgumentMetadata): T {
    return this.schema.parse(valor);
  }
}
