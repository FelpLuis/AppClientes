import { Injectable, Logger } from '@nestjs/common';
import sharp from 'sharp';
import { ATOR_SISTEMA, comContexto } from '../comum/contexto';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';
import { MensagensService } from '../mensagens/mensagens.service';
import { ArmazenamentoService } from '../midia/armazenamento.service';
import { espelharNoNoc } from '../noc/espelho';
import { enviarAoOpa } from '../opa/espelho';
import { VarreduraService } from './varredura.service';

const LARGURA_DA_MINIATURA = 400;

export interface TarefaDeMidia {
  midiaId: string;
  mime: string;
  chave: string;
}

/**
 * Pos-processamento da midia (§6.4, itens 3 a 5).
 *
 * Ordem que importa: varredura ANTES de qualquer coisa, remocao de EXIF antes de a
 * midia ficar visivel, miniatura por ultimo. A foto do roteador carrega a
 * geolocalizacao da casa do cliente no EXIF — entregar essa foto ao atendente sem
 * limpar seria vazar o endereco de quem so queria mostrar uma luz vermelha piscando.
 */
@Injectable()
export class MidiaWorker {
  private readonly logger = new Logger('midia-worker');

  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly armazenamento: ArmazenamentoService,
    private readonly varredura: VarreduraService,
    private readonly mensagens: MensagensService,
  ) {}

  async processar(tarefa: TarefaDeMidia, requestId: string): Promise<void> {
    const conteudo = await this.armazenamento.baixar(tarefa.chave);
    const resultado = await this.varredura.varrer(conteudo);

    await comContexto(
      { requestId, ator: { ...ATOR_SISTEMA }, ip: null, userAgent: null },
      async () => {
        if (!resultado.limpo) {
          await this.armazenamento.remover(tarefa.chave);
          await this.uow.executar(ATOR_SISTEMA, async (tx, auditar) => {
            await tx.mediaObject.update({
              where: { id: tarefa.midiaId },
              data: { scanStatus: 'infected' },
            });
            await auditar({
              action: 'media.infected',
              entity: 'media_object',
              entityId: tarefa.midiaId,
              after: { ameaca: resultado.ameaca },
            });
          });
          this.logger.warn({ midia: tarefa.midiaId, ameaca: resultado.ameaca }, 'midia recusada');
          return;
        }

        let thumbKey: string | null = null;

        if (tarefa.mime.startsWith('image/')) {
          // sharp descarta metadado por padrao: o arquivo reescrito sai sem EXIF,
          // sem GPS e sem o modelo do aparelho.
          const limpa = await sharp(conteudo).rotate().jpeg({ quality: 88 }).toBuffer();
          await this.armazenamento.enviar(tarefa.chave, limpa, 'image/jpeg');

          const miniatura = await sharp(conteudo)
            .rotate()
            .resize({ width: LARGURA_DA_MINIATURA, withoutEnlargement: true })
            .jpeg({ quality: 70 })
            .toBuffer();
          thumbKey = `${tarefa.chave}.thumb`;
          await this.armazenamento.enviar(thumbKey, miniatura, 'image/jpeg');
        }

        const liberada = await this.uow.executar(ATOR_SISTEMA, async (tx, auditar) => {
          const atualizada = await tx.mediaObject.update({
            where: { id: tarefa.midiaId },
            data: {
              scanStatus: 'clean',
              exifStrippedAt: tarefa.mime.startsWith('image/') ? new Date() : null,
              thumbKey,
              ...(tarefa.mime.startsWith('image/') ? { mime: 'image/jpeg' } : {}),
            },
          });
          await auditar({
            action: 'media.processed',
            entity: 'media_object',
            entityId: tarefa.midiaId,
            after: { exif_removido: tarefa.mime.startsWith('image/'), miniatura: Boolean(thumbKey) },
          });
          // O espelho da mensagem no NOC saiu sem este anexo (ainda não liberado):
          // manda de novo, agora com ele. Mensagem que veio do NOC não volta para lá.
          if (atualizada.messageId) {
            const mensagem = await tx.message.findFirst({
              where: { id: atualizada.messageId },
              select: { ticketId: true, clientMsgId: true, senderKind: true },
            });
            if (mensagem && !mensagem.clientMsgId?.startsWith('noc:')) {
              await espelharNoNoc(tx, { ticketId: mensagem.ticketId, mensagemIds: [atualizada.messageId] });
            }
            // O mesmo para o Webchat do Opa, que só recebe o que o cliente manda.
            if (mensagem?.senderKind === 'customer') {
              await enviarAoOpa(tx, { ticketId: mensagem.ticketId, mensagemIds: [atualizada.messageId] });
            }
          }
          return atualizada;
        });

        // Depois do commit, como todo evento. Se a mensagem ainda não existe (o arquivo
        // foi liberado antes de o envio anexá-lo), ela já sai com a URL e não há o
        // que reenviar.
        if (liberada.messageId) {
          await this.mensagens.republicar(liberada.messageId).catch((erro: unknown) => {
            // O anexo está liberado no banco; falhar o aviso não pode desfazer isso.
            // Quem abrir a conversa depois vê o arquivo normalmente.
            this.logger.warn(
              { midia: tarefa.midiaId, erro: erro instanceof Error ? erro.message : erro },
              'nao deu para avisar a conversa do anexo liberado',
            );
          });
        }
      },
    );
  }
}
