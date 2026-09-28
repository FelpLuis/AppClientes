import { Injectable, Logger } from '@nestjs/common';
import { Client as Minio } from 'minio';
import { config } from '../config/config';

const SEGUNDOS_PARA_ENVIAR = 5 * 60;
const SEGUNDOS_PARA_LER = 60;

/**
 * MinIO por URL pre-assinada (§6.4).
 *
 * O arquivo NUNCA passa pela API: o app envia direto para o MinIO com uma URL de 5
 * minutos. Isso tira o trafego de midia do processo que atende requisicao — um video
 * de 100 MB subindo nao pode segurar a fila de chamados.
 *
 * Para ler, URL de 60 segundos. Nenhum bucket e publico.
 */
@Injectable()
export class ArmazenamentoService {
  private readonly logger = new Logger('armazenamento');
  private readonly cliente: Minio;

  constructor() {
    const url = new URL(config().S3_ENDPOINT);
    this.cliente = new Minio({
      endPoint: url.hostname,
      port: Number(url.port || (url.protocol === 'https:' ? 443 : 80)),
      useSSL: url.protocol === 'https:',
      accessKey: config().MINIO_ROOT_USER,
      secretKey: config().MINIO_ROOT_PASSWORD,
    });
  }

  get bucket(): string {
    return config().S3_BUCKET_MEDIA;
  }

  async urlParaEnviar(chave: string): Promise<{ url: string; expiraEmSegundos: number }> {
    const url = await this.cliente.presignedPutObject(this.bucket, chave, SEGUNDOS_PARA_ENVIAR);
    return { url, expiraEmSegundos: SEGUNDOS_PARA_ENVIAR };
  }

  /**
   * Envio com validade escolhida. Os 5 minutos do chat servem para foto; um vídeo de
   * 1 GB numa conexão doméstica leva mais que isso só para começar o PUT.
   */
  async urlParaEnviarPor(chave: string, segundos: number): Promise<string> {
    return this.cliente.presignedPutObject(this.bucket, chave, segundos);
  }

  /** Leitura com validade escolhida: o player de vídeo pede pedaços durante o filme todo. */
  async urlParaLerPor(chave: string, segundos: number): Promise<string> {
    return this.cliente.presignedGetObject(this.bucket, chave, segundos);
  }

  async urlParaLer(chave: string): Promise<string> {
    return this.cliente.presignedGetObject(this.bucket, chave, SEGUNDOS_PARA_LER);
  }

  async estatisticas(chave: string): Promise<{ tamanho: number } | null> {
    try {
      const s = await this.cliente.statObject(this.bucket, chave);
      return { tamanho: s.size };
    } catch {
      return null;
    }
  }

  /** Le so o comeco do arquivo — o bastante para a assinatura, sem baixar 100 MB. */
  async lerInicio(chave: string, bytes: number): Promise<Buffer | null> {
    try {
      const fluxo = await this.cliente.getPartialObject(this.bucket, chave, 0, bytes);
      const pedacos: Buffer[] = [];
      for await (const p of fluxo) pedacos.push(p as Buffer);
      return Buffer.concat(pedacos);
    } catch (erro) {
      this.logger.warn(
        { chave, erro: erro instanceof Error ? erro.message : String(erro) },
        'nao consegui ler o inicio do objeto',
      );
      return null;
    }
  }

  async baixar(chave: string): Promise<Buffer> {
    const fluxo = await this.cliente.getObject(this.bucket, chave);
    const pedacos: Buffer[] = [];
    for await (const p of fluxo) pedacos.push(p as Buffer);
    return Buffer.concat(pedacos);
  }

  async enviar(chave: string, conteudo: Buffer, mime: string): Promise<void> {
    await this.cliente.putObject(this.bucket, chave, conteudo, conteudo.length, {
      'Content-Type': mime,
    });
  }

  async remover(chave: string): Promise<void> {
    await this.cliente.removeObject(this.bucket, chave).catch(() => undefined);
  }
}
