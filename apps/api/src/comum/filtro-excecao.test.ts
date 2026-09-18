import { HttpException, HttpStatus, NotFoundException } from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { FiltroDeExcecao } from './filtro-excecao';

const REQ_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function contexto() {
  const corpo = { json: vi.fn(), status: vi.fn() };
  corpo.status.mockReturnValue(corpo);
  const host = {
    switchToHttp: () => ({
      getRequest: () => ({
        requestId: REQ_ID,
        method: 'POST',
        originalUrl: '/chamados',
        body: { doc: '52998224725' },
      }),
      getResponse: () => corpo,
    }),
  } as unknown as ArgumentsHost;
  return { host, corpo };
}

describe('FiltroDeExcecao', () => {
  it('nunca devolve stack trace ao cliente', () => {
    const { host, corpo } = contexto();
    const erro = new Error('conexao ECONNREFUSED em 10.0.0.5:5432');
    new FiltroDeExcecao().catch(erro, host);

    const resposta = corpo.json.mock.calls[0]![0] as Record<string, unknown>;
    expect(corpo.status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(resposta).toEqual({
      codigo: 'interno',
      mensagem: 'Tivemos um problema aqui do nosso lado. Ja fomos avisados.',
      requestId: REQ_ID,
    });
    expect(JSON.stringify(resposta)).not.toContain('ECONNREFUSED');
    expect(JSON.stringify(resposta)).not.toContain('10.0.0.5');
  });

  it('nao deixa vazar mensagem do framework em ingles', () => {
    // Era o caso real: "Cannot GET /rota" chegava ate o cliente.
    const { host, corpo } = contexto();
    new FiltroDeExcecao().catch(new NotFoundException('Cannot GET /rota-que-nao-existe'), host);

    const resposta = corpo.json.mock.calls[0]![0] as { mensagem: string };
    expect(resposta.mensagem).toBe('Nao encontramos o que voce procura.');
  });

  it('usa a mensagem quando o proprio codigo a escreveu', () => {
    const { host, corpo } = contexto();
    new FiltroDeExcecao().catch(
      new HttpException({ mensagem: 'Este chamado ja foi encerrado.' }, HttpStatus.CONFLICT),
      host,
    );

    const resposta = corpo.json.mock.calls[0]![0] as { mensagem: string; codigo: string };
    expect(resposta).toMatchObject({ codigo: 'conflito', mensagem: 'Este chamado ja foi encerrado.' });
  });

  it('redige documento que apareca na mensagem do proprio codigo', () => {
    const { host, corpo } = contexto();
    new FiltroDeExcecao().catch(
      new HttpException({ mensagem: 'Documento 529.982.247-25 ja cadastrado.' }, HttpStatus.CONFLICT),
      host,
    );

    const resposta = corpo.json.mock.calls[0]![0] as { mensagem: string };
    expect(resposta.mensagem).not.toContain('529.982.247-25');
    expect(resposta.mensagem).toContain('[redigido]');
  });

  it('erro de validacao devolve o campo, nunca o valor enviado', () => {
    const { host, corpo } = contexto();
    const schema = z.object({ doc: z.string().length(11) });
    const erro = schema.safeParse({ doc: '52998224725999' }).error!;
    new FiltroDeExcecao().catch(erro, host);

    const resposta = corpo.json.mock.calls[0]![0] as { detalhes: { campo: string }[] };
    expect(corpo.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(resposta.detalhes.map((d) => d.campo)).toEqual(['doc']);
    expect(JSON.stringify(resposta)).not.toContain('52998224725999');
  });
});

describe('reconhecimento do erro de validacao', () => {
  it('reconhece ZodError vindo de OUTRA copia do zod', () => {
    // O bug real: com duas copias do zod no node_modules, `instanceof` da falso e
    // todo erro de validacao virava 500 na cara do cliente.
    const deOutraCopia = new Error('invalid') as Error & { issues: unknown[] };
    deOutraCopia.name = 'ZodError';
    deOutraCopia.issues = [{ path: ['documento'], message: 'Obrigatorio' }];

    const { host, corpo } = contexto();
    new FiltroDeExcecao().catch(deOutraCopia, host);

    const resposta = corpo.json.mock.calls[0]![0] as { codigo: string; detalhes: unknown[] };
    expect(resposta.codigo).toBe('validacao');
    expect(resposta.detalhes).toHaveLength(1);
  });

  it('nao confunde erro comum com erro de validacao', () => {
    const { host, corpo } = contexto();
    new FiltroDeExcecao().catch(new Error('falha qualquer'), host);
    expect((corpo.json.mock.calls[0]![0] as { codigo: string }).codigo).toBe('interno');
  });
});
