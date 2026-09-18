import { Injectable, Logger } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { createTransport, type Transporter } from 'nodemailer';
import { decryptOptional } from '@updown/db';
import { ATOR_SISTEMA, comContexto } from '../comum/contexto';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';
import { ArmazenamentoService } from '../midia/armazenamento.service';
import { config } from '../config/config';

const DIAS_DO_LINK = 7;

/**
 * "Receber esta conversa por e-mail" ao fechar o chamado (§13.4 do plano).
 *
 * A empresa retem tudo pelo prazo legal; o cliente ve 90 dias no app. Ao fechar, ele
 * pode levar a conversa embora — que tambem e o direito de acesso da LGPD, entao
 * precisa existir de qualquer forma.
 *
 * O PDF vai para o MinIO e o e-mail leva um LINK assinado, nao o anexo: anexo de
 * conversa com foto estoura caixa postal e fica para sempre no servidor de e-mail.
 */
@Injectable()
export class ConversaWorker {
  private readonly logger = new Logger('conversa');
  private readonly transporte: Transporter;

  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly armazenamento: ArmazenamentoService,
  ) {
    this.transporte = createTransport({
      host: config().SMTP_HOST,
      port: config().SMTP_PORT,
      secure: false,
      ignoreTLS: true,
    });
  }

  async enviar(tarefa: { ticketId: string }, requestId: string): Promise<void> {
    await comContexto(
      { requestId, ator: { ...ATOR_SISTEMA }, ip: null, userAgent: null },
      async () => {
        const dados = await this.uow.executar(ATOR_SISTEMA, async (tx) => {
          const chamado = await tx.ticket.findUnique({
            where: { id: tarefa.ticketId },
            include: { customer: { select: { name: true, emailEnc: true } } },
          });
          if (!chamado) return null;
          const mensagens = await tx.message.findMany({
            where: { ticketId: tarefa.ticketId },
            orderBy: { createdAt: 'asc' },
          });
          return { chamado, mensagens };
        });

        if (!dados) {
          this.logger.warn({ chamado: tarefa.ticketId }, 'chamado sumiu antes do PDF');
          return;
        }

        const pdf = await this.montarPdf(dados);
        const chave = `conversas/${dados.chamado.customerId}/${dados.chamado.protocol}.pdf`;
        await this.armazenamento.enviar(chave, pdf, 'application/pdf');

        const email = decryptOptional(dados.chamado.customer.emailEnc as Buffer | null);
        const url = await this.armazenamento.urlParaLer(chave);

        if (email) {
          await this.transporte.sendMail({
            from: config().EMAIL_REMETENTE,
            to: email,
            subject: `Conversa do protocolo ${dados.chamado.protocol} — UpDown Internet`,
            text:
              `Ola, ${dados.chamado.customer.name}.\n\n` +
              `Segue a conversa do protocolo ${dados.chamado.protocol}, como voce pediu.\n\n` +
              `${url}\n\n` +
              `O link vale por ${DIAS_DO_LINK} dias. Depois disso, peca de novo pelo app.\n`,
          });
        }

        await this.uow.executar(ATOR_SISTEMA, async (_tx, auditar) => {
          await auditar({
            action: 'ticket.transcript_sent',
            entity: 'ticket',
            entityId: tarefa.ticketId,
            after: {
              protocolo: dados.chamado.protocol,
              mensagens: dados.mensagens.length,
              // Nao gravamos o e-mail: ele e dado pessoal e ja esta cifrado na
              // tabela do cliente. Aqui basta saber que foi enviado.
              enviado: Boolean(email),
            },
          });
        });
      },
    );
  }

  private async montarPdf(dados: {
    chamado: { protocol: string; channel: string; openedAt: Date; closedAt: Date | null };
    mensagens: { senderKind: string; body: string | null; createdAt: Date }[];
  }): Promise<Buffer> {
    return new Promise((resolver, rejeitar) => {
      const doc = new PDFDocument({ size: 'A4', margin: 50 });
      const pedacos: Buffer[] = [];
      doc.on('data', (p: Buffer) => pedacos.push(p));
      doc.on('end', () => resolver(Buffer.concat(pedacos)));
      doc.on('error', rejeitar);

      const emPtBr = (d: Date) => d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });

      doc.fontSize(18).text('UpDown Internet — conversa do atendimento');
      doc.moveDown(0.5);
      doc.fontSize(11).text(`Protocolo: ${dados.chamado.protocol}`);
      doc.text(`Canal: ${dados.chamado.channel}`);
      doc.text(`Aberto em: ${emPtBr(dados.chamado.openedAt)}`);
      if (dados.chamado.closedAt) doc.text(`Encerrado em: ${emPtBr(dados.chamado.closedAt)}`);
      doc.moveDown();
      doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke();
      doc.moveDown();

      const quem: Record<string, string> = {
        customer: 'Voce',
        staff: 'Atendimento',
        ai: 'Assistente',
        system: 'Sistema',
      };

      for (const m of dados.mensagens) {
        doc.fontSize(9).fillColor('#666').text(`${quem[m.senderKind] ?? m.senderKind} — ${emPtBr(m.createdAt)}`);
        doc.fontSize(11).fillColor('#000').text(m.body ?? '(anexo)', { paragraphGap: 8 });
      }

      doc.end();
    });
  }
}
