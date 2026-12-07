import { z } from 'zod';

/**
 * Teste de velocidade contra o servidor da UpDown.
 *
 * O ping não carrega informação útil: importa o tempo de ida e volta que o app mede
 * em torno dele.
 */
export const pingDeVelocidade = z.object({
  servidor: z.string(),
  /** Maior bloco que o download aceita, em bytes. */
  maximoDownloadBytes: z.number().int().positive(),
  /** Maior corpo que o upload aceita, em bytes. */
  maximoUploadBytes: z.number().int().positive(),
});
export type PingDeVelocidade = z.infer<typeof pingDeVelocidade>;

/**
 * De onde o pedido do app saiu, para o cartão "Meu Wi-Fi".
 *
 * Não devolve o IP: o app não precisa dele para dizer "é a nossa rede", e endereço
 * na tela vira captura de tela no grupo da família.
 */
export const origemDaConexao = z.object({
  /** `null`: a API não tem as faixas da rede configuradas e não sabe dizer. */
  naRedeDaUpdown: z.boolean().nullable(),
});
export type OrigemDaConexao = z.infer<typeof origemDaConexao>;

export const uploadDeVelocidade = z.object({
  bytes: z.number().int().nonnegative(),
});
export type UploadDeVelocidade = z.infer<typeof uploadDeVelocidade>;

/**
 * Retrato da conexão do celular no momento em que o cliente abre um chamado de
 * suporte, para o atendente do NOC não começar por "está no Wi-Fi ou no 4G?".
 *
 * O app mede sozinho logo depois de abrir o chamado (o cliente é avisado no
 * formulário) e manda uma vez. Pedaço que o aparelho não deu vem `null`, e `avisos`
 * diz por quê — o atendente não pede de novo a localização que o cliente negou.
 */
export const diagnosticoDoAparelho = z.object({
  medidoEm: z.string().datetime({ offset: true }),
  conexao: z.enum(['wifi', 'movel', 'cabo', 'sem_conexao', 'desconhecida']),
  /** Nome da rede Wi-Fi. O Android só entrega com permissão de localização. */
  redeWifi: z.string().trim().max(64).nullable(),
  /** Operadora dos dados móveis (a da rede, não a do chip: no roaming é outra). */
  operadora: z.string().trim().max(64).nullable(),
  /** Mesmo cálculo do cartão "Meu Wi-Fi": o pedido saiu da rede da UpDown? */
  naRedeDaUpdown: z.boolean().nullable(),
  localizacao: z
    .object({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      precisaoMetros: z.number().nonnegative().max(1_000_000),
    })
    .nullable(),
  velocidade: z
    .object({
      downloadMbps: z.number().nonnegative().max(100_000),
      uploadMbps: z.number().nonnegative().max(100_000),
      pingMs: z.number().int().nonnegative().max(60_000),
      jitterMs: z.number().int().nonnegative().max(60_000),
      servidor: z.string().max(200),
    })
    .nullable(),
  /**
   * `localizacao_negada`, `localizacao_desligada`, `localizacao_sem_sinal`,
   * `localizacao_aproximada`, `wifi_sem_nome`, `teste_falhou`, `teste_sem_conexao`. Texto curto e não enum: versão nova do app
   * com aviso novo não pode ter o diagnóstico inteiro recusado por isso.
   */
  avisos: z.array(z.string().max(40)).max(10),
});
export type DiagnosticoDoAparelho = z.infer<typeof diagnosticoDoAparelho>;

/**
 * Leitura que o app repete a cada 20 s enquanto o cliente está na conversa de um
 * chamado de suporte aberto: o atendente vê na hora quando o celular larga o Wi-Fi e
 * cai no 4G, para onde ele foi e quanto a internet está entregando agora. Se é a rede
 * da UpDown, quem diz é a API, pelo IP do próprio pedido.
 *
 * `velocidade` só vem no Wi-Fi/cabo: no 4G um teste a cada 20 s acabaria com o pacote
 * do cliente. `localizacao` só vem se a permissão já foi dada na abertura. `avisos`
 * diz por que o nome do Wi-Fi não veio (`localizacao_desligada`, `localizacao_negada`,
 * `localizacao_aproximada`, `wifi_sem_nome`). Os três são opcionais porque APK antigo
 * manda sem eles.
 */
export const conexaoDoAparelho = diagnosticoDoAparelho
  .pick({
    medidoEm: true,
    conexao: true,
    redeWifi: true,
    operadora: true,
  })
  .extend({
    localizacao: diagnosticoDoAparelho.shape.localizacao.optional(),
    velocidade: diagnosticoDoAparelho.shape.velocidade.optional(),
    // O app manda `null` quando não há aviso (visto em produção em 07/12/2026).
    avisos: diagnosticoDoAparelho.shape.avisos.nullish(),
  });
export type ConexaoDoAparelho = z.infer<typeof conexaoDoAparelho>;

/** A leitura como fica guardada no chamado e vai ao NOC: com o veredito da API. */
export const conexaoAtualDoAparelho = conexaoDoAparelho.extend({
  naRedeDaUpdown: z.boolean().nullable(),
});
export type ConexaoAtualDoAparelho = z.infer<typeof conexaoAtualDoAparelho>;
