import type { OpenAPIObject } from '@nestjs/swagger';
import { jsonSchemaDosContratos } from '@updown/contracts';

/**
 * Preenche o documento OpenAPI com os contratos Zod.
 *
 * O NestJS monta o documento a partir de decorators, e nos validamos com Zod — entao,
 * sem isto, o `/docs-json` sai com 14 rotas e ZERO schemas: o Swagger vira uma lista de
 * caminhos sem forma, e nao da para gerar cliente nenhum a partir dele.
 *
 * A tabela abaixo e o unico lugar que liga rota a contrato. Anotar as 14 rotas com
 * decorator daria o mesmo resultado espalhado por 4 arquivos, e uma rota nova sem
 * anotacao passaria despercebida — aqui ela aparece como buraco na tabela.
 */
const ref = (nome: string) => ({ $ref: `#/components/schemas/${nome}` });
const lista = (nome: string) => ({ type: 'array', items: ref(nome) });

interface LigacaoDeRota {
  corpo?: string;
  resposta?: string | { array: string };
  resumo?: string;
}

const ROTAS: Record<string, LigacaoDeRota> = {
  'get /health': { resposta: 'RespostaSaude' },
  'get /health/live': {},
  'post /auth/otp': { corpo: 'PedirOtp', resposta: 'RespostaPedirOtp' },
  'post /auth/verify': { corpo: 'VerificarOtp', resposta: 'Sessao' },
  'post /auth/refresh': { corpo: 'RenovarSessao', resposta: 'Sessao' },
  'post /auth/logout': {},
  'post /tickets': { corpo: 'AbrirChamado', resposta: 'Chamado' },
  'get /tickets': { resposta: { array: 'Chamado' } },
  'get /tickets/queue': { resposta: { array: 'ItemDaFila' } },
  'get /tickets/{id}': { resposta: 'Chamado' },
  'post /tickets/{id}/close': { corpo: 'FecharChamado', resposta: 'Chamado' },
  'get /tickets/{id}/messages': { resposta: { array: 'Mensagem' } },
  'post /tickets/{id}/messages': { corpo: 'EnviarMensagem', resposta: 'Mensagem' },
  'post /tickets/{id}/read': { corpo: 'MarcarComoLidas' },
  'post /media/presign': { corpo: 'PedirUpload', resposta: 'UploadAutorizado' },
  'post /media/confirm': { corpo: 'ConfirmarUpload', resposta: 'MidiaConfirmada' },
  'get /raffles/current': { resposta: 'SorteioNaHome' },

  'post /staff/login': { corpo: 'LoginAtendente', resposta: 'SessaoDeAtendente' },
  'get /staff/customers/{id}/audit': { resposta: 'LinhaDoTempoDeAuditoria' },
  'post /staff/customers/{id}/reveal-document': { corpo: 'RevelarDocumento', resposta: 'DocumentoRevelado' },

  'get /devices/{contratoId}/status': {},
  'get /devices/{contratoId}/actions': { resposta: { array: 'AcaoNoAparelho' } },
  'post /devices/{contratoId}/reboot': { corpo: 'PedirReboot', resposta: 'AcaoNoAparelho' },
  'post /devices/{contratoId}/wifi-password': { corpo: 'TrocarSenhaDoWifi', resposta: 'AcaoNoAparelho' },
  'get /contracts/{contratoId}/trust-release': { resposta: 'SaldoDeLiberacao' },
  'post /contracts/{contratoId}/trust-release': { corpo: 'PedirLiberacao', resposta: 'LiberacaoConcedida' },
};

export function completarOpenApi(doc: OpenAPIObject): OpenAPIObject {
  const componentes = (doc.components ??= {});
  componentes.schemas = {
    ...(componentes.schemas ?? {}),
    ...jsonSchemaDosContratos(),
  } as NonNullable<OpenAPIObject['components']>['schemas'];

  const semLigacao: string[] = [];

  for (const [caminho, metodos] of Object.entries(doc.paths)) {
    for (const [metodo, operacao] of Object.entries(metodos)) {
      if (!['get', 'post', 'put', 'patch', 'delete'].includes(metodo)) continue;

      const chave = `${metodo} ${caminho}`;
      const ligacao = ROTAS[chave];
      if (!ligacao) {
        semLigacao.push(chave);
        continue;
      }

      const op = operacao as Record<string, unknown>;

      if (ligacao.corpo) {
        op.requestBody = {
          required: true,
          content: { 'application/json': { schema: ref(ligacao.corpo) } },
        };
      }

      const respostas = (op.responses ?? {}) as Record<string, Record<string, unknown>>;
      if (ligacao.resposta) {
        const schema =
          typeof ligacao.resposta === 'string' ? ref(ligacao.resposta) : lista(ligacao.resposta.array);
        const status = metodo === 'post' && caminho === '/tickets' ? '201' : '200';
        respostas[status] = {
          ...(respostas[status] ?? { description: 'Sucesso' }),
          content: { 'application/json': { schema } },
        };
      }

      // Todo erro do sistema sai no mesmo envelope. Declarar aqui evita repetir a
      // anotacao em cada rota e mantem a promessa igual em todas.
      for (const [status, descricao] of Object.entries({
        400: 'Dados invalidos',
        401: 'Sem sessao valida',
        404: 'Nao encontrado',
        409: 'Conflito de idempotencia',
        429: 'Limite de tentativas excedido',
      })) {
        respostas[status] = {
          description: descricao,
          content: { 'application/json': { schema: ref('ErroApi') } },
        };
      }
      op.responses = respostas;
    }
  }

  if (semLigacao.length > 0) {
    // Barulhento de proposito: rota nova sem contrato e o comeco da divergencia
    // entre o que a API devolve e o que o app espera.
    console.warn(
      `  aviso: rotas sem contrato declarado em src/openapi.ts: ${semLigacao.join(', ')}`,
    );
  }

  return doc;
}
