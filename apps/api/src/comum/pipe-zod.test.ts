import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { PipeZod } from './pipe-zod';

const metadata = { type: 'body' as const };

describe('PipeZod', () => {
  const schema = z.object({ protocolo: z.string().min(1), prioridade: z.number().int().min(1) });

  it('devolve o valor tipado quando valido', () => {
    const pipe = new PipeZod(schema);
    expect(pipe.transform({ protocolo: '20260918-000123', prioridade: 1 }, metadata)).toEqual({
      protocolo: '20260918-000123',
      prioridade: 1,
    });
  });

  it('descarta campo nao declarado', () => {
    // Sem isto, um campo a mais no corpo chegaria ate o banco sem ninguem validar.
    const pipe = new PipeZod(schema);
    expect(pipe.transform({ protocolo: 'x', prioridade: 1, admin: true }, metadata)).toEqual({
      protocolo: 'x',
      prioridade: 1,
    });
  });

  it('lanca ZodError com o caminho do campo', () => {
    const pipe = new PipeZod(schema);
    expect(() => pipe.transform({ protocolo: '', prioridade: 0 }, metadata)).toThrow();
    try {
      pipe.transform({ protocolo: '', prioridade: 0 }, metadata);
    } catch (erro) {
      const issues = (erro as z.ZodError).issues;
      expect(issues.map((i) => i.path.join('.'))).toEqual(['protocolo', 'prioridade']);
    }
  });
});

describe('PipeZod aplicado no lugar errado', () => {
  it('acusa uso em parametro de decorator proprio', () => {
    // Era o bug real: @UsePipes no metodo aplicava o schema tambem ao @AtorAtual(),
    // e o cliente recebia "campo obrigatorio" sobre um campo que mandou certo.
    const pipe = new PipeZod(z.object({ canal: z.string() }));
    expect(() => pipe.transform({ kind: 'customer' }, { type: 'custom' })).toThrow(/@Body/);
  });
});
