import { Injectable, Logger } from '@nestjs/common';
import { config } from '../config/config';
import { FalhaDeIntegracao } from './portas';

/**
 * Documentos de cobrança do IXC: PDF do boleto e PIX.
 *
 * Fora do `IxcHttp` (que só lista) porque são ações do webservice — POST sem
 * `ixcsoft: listar` — e o `get_pix` pode **registrar a cobrança PIX no banco** quando
 * o título ainda não tem uma. Para o cliente é exatamente o que ele pediu; mesmo
 * assim não é leitura pura, e fica separado.
 *
 * Formatos conferidos em produção, título 516361 do contrato de teste 14277,
 * 23/09/2026:
 *  - `get_boleto {"boletos":"<id>","atualiza_boleto":"N","tipo_boleto":"arquivo",
 *    "base64":"S",...}` → texto base64 de um `%PDF-1.7`, em 0,2 s.
 *  - `get_pix {"id_areceber":"<id>"}` → `{type:"success", pix:{qrCode:{qrcode,
 *    imagemQrcode}, dadosPix:{valor:{original}}}}`, em 0,2 s.
 */
@Injectable()
export class IxcCobranca {
  private readonly logger = new Logger('ixc-cobranca');

  private autorizacao(): string {
    const token = config().IXC_TOKEN;
    const valor = token.includes(':') ? Buffer.from(token).toString('base64') : token;
    return `Basic ${valor}`;
  }

  private async post(recurso: string, corpo: unknown): Promise<Response> {
    const base = config().IXC_BASE_URL.replace(/\/+$/, '');
    try {
      return await fetch(`${base}/${recurso}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: this.autorizacao() },
        body: JSON.stringify(corpo),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (erro) {
      const e = erro as Error;
      const tipo = e.name === 'TimeoutError' || e.name === 'AbortError' ? 'timeout' : 'indisponivel';
      this.logger.warn({ recurso, tipo }, 'IXC nao respondeu');
      throw new FalhaDeIntegracao('ixc', tipo, `IXC ${recurso}: ${tipo}`);
    }
  }

  /**
   * 2ª via em PDF. `atualiza_boleto=N`: o IXC gera o documento do título como ele
   * está, sem recalcular vencimento nem registrar nada novo no banco.
   */
  async boletoPdf(faturaId: string): Promise<Buffer> {
    const resposta = await this.post('get_boleto', {
      boletos: faturaId,
      juro: 'N',
      multa: 'N',
      atualiza_boleto: 'N',
      tipo_boleto: 'arquivo',
      base64: 'S',
    });
    if (!resposta.ok) {
      throw new FalhaDeIntegracao('ixc', 'indisponivel', `IXC get_boleto: HTTP ${resposta.status}`);
    }
    const texto = (await resposta.text()).trim();
    // Erro vem como JSON `{type:"error"}` com status 200; PDF vem como base64 cru.
    if (texto.startsWith('{')) {
      const erro = JSON.parse(texto) as { message?: string };
      this.logger.warn({ fatura: faturaId }, 'IXC recusou gerar o boleto');
      throw new FalhaDeIntegracao('ixc', 'recusado', `IXC get_boleto: ${erro.message ?? 'erro'}`);
    }
    const pdf = Buffer.from(texto, 'base64');
    if (pdf.subarray(0, 5).toString('latin1') !== '%PDF-') {
      throw new FalhaDeIntegracao('ixc', 'recusado', 'IXC get_boleto: resposta nao e PDF');
    }
    return pdf;
  }

  async pix(faturaId: string): Promise<{ copiaECola: string; qrCodePngBase64: string | null }> {
    const resposta = await this.post('get_pix', { id_areceber: faturaId });
    if (!resposta.ok) {
      throw new FalhaDeIntegracao('ixc', 'indisponivel', `IXC get_pix: HTTP ${resposta.status}`);
    }
    const corpo = (await resposta.json().catch(() => null)) as {
      type?: string;
      message?: string;
      pix?: { qrCode?: { qrcode?: string; imagemQrcode?: string } };
    } | null;
    const copiaECola = corpo?.pix?.qrCode?.qrcode?.trim();
    if (corpo?.type !== 'success' || !copiaECola) {
      this.logger.warn({ fatura: faturaId }, 'IXC nao gerou o PIX');
      throw new FalhaDeIntegracao('ixc', 'recusado', `IXC get_pix: ${corpo?.message ?? 'sem codigo'}`);
    }
    const imagem = corpo.pix?.qrCode?.imagemQrcode?.replace(/^data:image\/\w+;base64,/, '') ?? null;
    return { copiaECola, qrCodePngBase64: imagem || null };
  }
}
