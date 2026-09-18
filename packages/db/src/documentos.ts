/**
 * Geracao e validacao de CPF/CNPJ.
 *
 * O seed precisa de documentos com digito verificador correto, senao a validacao
 * de entrada da sessao 2 recusaria os proprios dados de demonstracao. E precisam
 * ser SINTETICOS: usar CPF de pessoa real em base de demonstracao e incidente de
 * dado pessoal, nao economia de tempo.
 */

function digitosVerificadoresCpf(base: number[]): [number, number] {
  const calcular = (numeros: number[], pesoInicial: number): number => {
    const soma = numeros.reduce((acc, n, i) => acc + n * (pesoInicial - i), 0);
    const resto = (soma * 10) % 11;
    return resto >= 10 ? 0 : resto;
  };
  const d1 = calcular(base, 10);
  const d2 = calcular([...base, d1], 11);
  return [d1, d2];
}

export function gerarCpf(sortear: () => number): string {
  const base = Array.from({ length: 9 }, () => Math.floor(sortear() * 10));
  // 111.111.111-11 e afins passam no digito verificador mas sao recusados na vida real.
  if (base.every((d) => d === base[0])) base[0] = (base[0]! + 1) % 10;
  const [d1, d2] = digitosVerificadoresCpf(base);
  return [...base, d1, d2].join('');
}

function digitoCnpj(numeros: number[]): number {
  const pesos = numeros.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const soma = numeros.reduce((acc, n, i) => acc + n * pesos[i]!, 0);
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

export function gerarCnpj(sortear: () => number): string {
  const base = [...Array.from({ length: 8 }, () => Math.floor(sortear() * 10)), 0, 0, 0, 1];
  const d1 = digitoCnpj(base);
  const d2 = digitoCnpj([...base, d1]);
  return [...base, d1, d2].join('');
}

export function cpfValido(valor: string): boolean {
  const d = valor.replace(/\D/g, '');
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const base = d.slice(0, 9).split('').map(Number);
  const [d1, d2] = digitosVerificadoresCpf(base);
  return d[9] === String(d1) && d[10] === String(d2);
}

export function cnpjValido(valor: string): boolean {
  const d = valor.replace(/\D/g, '');
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const base = d.slice(0, 12).split('').map(Number);
  const d1 = digitoCnpj(base);
  const d2 = digitoCnpj([...base, d1]);
  return d[12] === String(d1) && d[13] === String(d2);
}

export function documentoValido(valor: string): boolean {
  const d = valor.replace(/\D/g, '');
  return d.length === 11 ? cpfValido(d) : d.length === 14 ? cnpjValido(d) : false;
}

/**
 * PRNG com semente fixa (mulberry32). O seed precisa ser deterministico: se cada
 * rodada gera outros dados, o roteiro de demonstracao da sessao 6 quebra e nenhum
 * defeito e reproduzivel.
 */
export function prngComSemente(semente: number): () => number {
  let estado = semente >>> 0;
  return () => {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
