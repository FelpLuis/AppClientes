import { Injectable, InternalServerErrorException, type ArgumentMetadata, type PipeTransform } from '@nestjs/common';
import type { ZodSchema } from 'zod';

/**
 * Validacao de entrada com Zod.
 *
 * Uma pilha de validacao so, nao duas: `packages/contracts` ja define os schemas em
 * Zod, e o mesmo schema vale para a API, o console e o app. Usar class-validator aqui
 * significaria manter a mesma regra escrita em dois lugares, que e como as duas
 * acabam divergindo.
 *
 * O ZodError sobe e o FiltroDeExcecao traduz para o envelope em portugues, devolvendo
 * o NOME do campo e o problema — nunca o valor enviado, que pode ser o documento.
 *
 * Use SEMPRE no parametro, nunca com @UsePipes no metodo:
 *
 *   criar(@AtorAtual() ator: Ator, @Body(new PipeZod(abrirChamado)) corpo: AbrirChamado)
 *
 * `@UsePipes` aplica o pipe a TODOS os argumentos do handler, inclusive os de
 * decorator proprio como `@AtorAtual()`. O schema entao roda contra o objeto errado e
 * o cliente recebe "campo obrigatorio" sobre um campo que ele mandou certo.
 */
@Injectable()
export class PipeZod<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodSchema<T>) {}

  transform(valor: unknown, metadata: ArgumentMetadata): T {
    if (metadata.type === 'custom') {
      // Erro de programacao, nao do cliente: 500 com mensagem para quem esta codando.
      throw new InternalServerErrorException(
        'PipeZod aplicado a um parametro de decorator proprio. Use @Body(new PipeZod(...)).',
      );
    }
    return this.schema.parse(valor);
  }
}
