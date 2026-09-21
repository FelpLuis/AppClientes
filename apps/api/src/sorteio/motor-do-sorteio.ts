import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * O motor do sorteio verificável (§9.2).
 *
 * Tudo aqui é função pura, sem banco e sem relógio, por um motivo prático: **a página
 * pública precisa refazer exatamente esta conta**, e quem desconfia precisa conseguir
 * refazê-la com `sha256sum` e uma calculadora. Regra de negócio misturada com I/O
 * vira conta que só o servidor sabe fazer — e um sorteio que só a empresa sabe
 * conferir não vale mais do que a palavra da empresa.
 *
 * A fórmula, inteira:
 *
 *     bilhete = (HMAC-SHA256(seed, "entropia|snapshot_sha256") mod N) + 1
 *
 * `seed` é secreto até a revelação, mas comprometido antes do período por
 * `sha256(seed)`. `entropia` é pública e imprevisível (Loteria Federal). `snapshot`
 * amarra o resultado à lista exata de participantes — sem ele, a empresa poderia
 * acrescentar bilhetes depois de ver o número sorteado.
 */

export const ALGORITMO = 'HMAC-SHA256(seed, entropia|snapshot) mod N' as const;

/** 32 bytes. O seed é o único segredo do mecanismo e vive cifrado até a revelação. */
export function gerarSeed(): string {
  return randomBytes(32).toString('hex');
}

/** O que é publicado ANTES do período. Com o seed revelado depois, qualquer um confere. */
export function hashDoCommit(seed: string): string {
  return createHash('sha256').update(seed, 'utf8').digest('hex');
}

export function conferirCommit(seed: string, commitHash: string): boolean {
  const calculado = Buffer.from(hashDoCommit(seed), 'hex');
  const publicado = Buffer.from(commitHash, 'hex');
  return calculado.length === publicado.length && timingSafeEqual(calculado, publicado);
}

export interface BilheteDoSnapshot {
  numero: number;
  contratoId: string;
  origem: string;
}

/**
 * O CSV de elegíveis.
 *
 * Formato fixo e ordem determinística por número de bilhete — não por data de
 * inserção, que muda entre execuções. `\n` e não `\r\n`: o hash tem que bater com o
 * que um `sha256sum` no Linux calcula, e o `\r` faria a conferência falhar por um
 * motivo que ninguém adivinha.
 *
 * O contrato entra como UUID, não como nome ou documento: o CSV é público, e quem
 * conferir o sorteio não precisa — nem pode — saber quem é cada participante.
 */
export function montarCsv(bilhetes: BilheteDoSnapshot[]): string {
  const linhas = ['bilhete,contrato_id,origem'];
  for (const b of [...bilhetes].sort((a, z) => a.numero - z.numero)) {
    linhas.push(`${b.numero},${b.contratoId},${b.origem}`);
  }
  return `${linhas.join('\n')}\n`;
}

export function sha256Hex(conteudo: string): string {
  return createHash('sha256').update(conteudo, 'utf8').digest('hex');
}

/**
 * A mensagem exata que entra no HMAC.
 *
 * Publicada junto com a prova. Sem ela, "recalcule você mesmo" é convite para
 * adivinhar onde vai o separador — e quem não acerta conclui que a conta não bate.
 */
export function mensagemDoSorteio(entropia: string, snapshotSha256: string): string {
  return `${entropia.trim()}|${snapshotSha256}`;
}

export interface Sorteio {
  seed: string;
  entropia: string;
  snapshotSha256: string;
  /** Quantos bilhetes o snapshot tinha. */
  n: number;
}

export interface ResultadoDoSorteio {
  mensagem: string;
  hmacHex: string;
  restoDecimal: string;
  bilheteVencedor: number;
}

/**
 * A apuração.
 *
 * O HMAC inteiro vira um inteiro de 256 bits e tira o resto por N. O viés do módulo
 * existe — os primeiros bilhetes são marginalmente mais prováveis — mas com N na casa
 * dos milhares e 2^256 possibilidades ele é da ordem de 10^-73. Rejeitar amostras
 * para eliminá-lo custaria a propriedade que importa mais aqui: a conta caber numa
 * linha que o cliente refaz sozinho.
 */
export function sortear({ seed, entropia, snapshotSha256, n }: Sorteio): ResultadoDoSorteio {
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error('Sorteio sem participantes: N precisa ser inteiro positivo.');
  }

  const mensagem = mensagemDoSorteio(entropia, snapshotSha256);
  const hmacHex = createHmac('sha256', seed).update(mensagem, 'utf8').digest('hex');
  const resto = BigInt(`0x${hmacHex}`) % BigInt(n);

  return {
    mensagem,
    hmacHex,
    // Decimal como string: 2^256 não cabe em `number`, e arredondar aqui seria
    // publicar uma prova que não fecha.
    restoDecimal: resto.toString(10),
    // +1 porque bilhete começa em 1. O cliente que recebeu o bilhete 1 não entende
    // "o vencedor é o índice 0".
    bilheteVencedor: Number(resto) + 1,
  };
}

/**
 * Refaz a conta a partir do que foi publicado e diz se bate.
 *
 * É o que a página de verificação roda — e o que um teste roda contra uma prova
 * gravada no banco. Se um dia alguém editar `raffle_results` na mão, isto acusa.
 */
export function conferirSorteio(prova: {
  seed: string;
  commitHash: string;
  entropia: string;
  snapshotSha256: string;
  n: number;
  bilheteVencedor: number;
}): { confere: boolean; problemas: string[] } {
  const problemas: string[] = [];

  if (!conferirCommit(prova.seed, prova.commitHash)) {
    problemas.push('O sha256 do seed revelado não bate com o commit publicado.');
  }

  const refeito = sortear({
    seed: prova.seed,
    entropia: prova.entropia,
    snapshotSha256: prova.snapshotSha256,
    n: prova.n,
  });
  if (refeito.bilheteVencedor !== prova.bilheteVencedor) {
    problemas.push(
      `Recalculado dá o bilhete ${refeito.bilheteVencedor}, e o publicado é ${prova.bilheteVencedor}.`,
    );
  }

  return { confere: problemas.length === 0, problemas };
}
