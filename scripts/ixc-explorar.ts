/**
 * Reconhecimento do webservice do IXC — o passo 3 do §14 do plano de ação
 * ("levantar o inventário do IXC") feito por código, não por suposição.
 *
 *   pnpm ixc:explorar                 # cliente, contrato e login da central
 *   pnpm ixc:explorar cliente         # só uma tabela
 *
 * Ele NÃO grava nada e NÃO importa ninguém. Só pergunta ao IXC o que existe, para
 * o sincronizador ser escrito contra os campos que o seu IXC realmente devolve —
 * versão, módulos contratados e campos personalizados mudam de provedor para
 * provedor, e chutar nome de coluna custa uma rodada inteira de depuração.
 *
 * **Ele não imprime dado pessoal.** Nome de campo, tipo e tamanho do valor; o valor
 * em si sai mascarado. O terminal vira log, o log vira anexo de mensagem, e CPF de
 * cliente de verdade não tem por que passear por aí.
 */
import 'dotenv/config';

const BASE = (process.env.IXC_BASE_URL ?? '').replace(/\/+$/, '');
const TOKEN = process.env.IXC_TOKEN ?? '';

/**
 * O painel do IXC entrega o token como `<id>:<chave>`, e o cabeçalho pede isso em
 * base64. Quem já colou o valor codificado no `.env` não precisa codificar de novo:
 * a presença dos dois-pontos é o que distingue os dois casos.
 */
function autorizacao(): string {
  const valor = TOKEN.includes(':') ? Buffer.from(TOKEN).toString('base64') : TOKEN;
  return `Basic ${valor}`;
}

interface Resposta {
  status: number;
  total?: number;
  registros?: Record<string, unknown>[];
  bruto?: string;
}

async function listar(tabela: string, quantidade = 1): Promise<Resposta> {
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), 20_000);
  try {
    const r = await fetch(`${BASE}/${tabela}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: autorizacao(),
        // Sem este cabeçalho o IXC entende a chamada como INSERÇÃO. Vale reler:
        // um POST sem `ixcsoft: listar` cria registro no sistema do provedor.
        ixcsoft: 'listar',
      },
      body: JSON.stringify({
        qtype: `${tabela}.id`,
        query: '0',
        oper: '>',
        page: '1',
        rp: String(quantidade),
        sortname: `${tabela}.id`,
        sortorder: 'asc',
      }),
      signal: controle.signal,
    });

    const texto = await r.text();
    try {
      const json = JSON.parse(texto) as { total?: number | string; registros?: Record<string, unknown>[] };
      return {
        status: r.status,
        total: Number(json.total ?? 0),
        registros: json.registros ?? [],
      };
    } catch {
      // HTML de tela de login, texto de erro do proxy: o que veio importa mais do
      // que "falhou ao interpretar JSON".
      return { status: r.status, bruto: texto.slice(0, 300) };
    }
  } catch (erro) {
    const e = erro as Error;
    return { status: 0, bruto: e.name === 'AbortError' ? 'tempo esgotado (20 s)' : e.message };
  } finally {
    clearTimeout(relogio);
  }
}

/** Mostra a FORMA do valor, nunca o valor. */
function descrever(valor: unknown): string {
  if (valor === null || valor === undefined) return 'nulo';
  const s = String(valor);
  if (s === '') return 'vazio';
  if (/^\d{11}$|^\d{14}$/.test(s.replace(/\D/g, '')) && s.replace(/\D/g, '').length >= 11) {
    return `documento (${s.length} caracteres)`;
  }
  if (/^\d+$/.test(s)) return `numero (${s.length} digitos)`;
  if (/^[0-9a-f]{32}$/i.test(s)) return 'hash md5 (32 hex)';
  if (/^\$2[aby]\$/.test(s)) return 'hash bcrypt';
  if (/^\$argon2/.test(s)) return 'hash argon2';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return 'data';
  return `texto (${s.length} caracteres)`;
}

/** Campos que interessam ao login e ao espelho, em qualquer nome plausível. */
const DE_INTERESSE = /senha|password|login|usuario|cpf|cnpj|cnpj_cpf|documento|ativo|status|bloquea|contrato/i;

async function explorar(tabela: string): Promise<void> {
  const r = await listar(tabela);
  console.log('');
  console.log(`  ── ${tabela} ${'─'.repeat(Math.max(0, 40 - tabela.length))}`);

  if (r.status !== 200 || r.bruto) {
    console.log(`     HTTP ${r.status} — ${r.bruto ?? 'sem corpo'}`);
    return;
  }

  console.log(`     HTTP 200 · ${r.total ?? 0} registro(s) nesta tabela`);
  const primeiro = r.registros?.[0];
  if (!primeiro) {
    console.log('     tabela vazia (ou o filtro nao pegou nada)');
    return;
  }

  const campos = Object.keys(primeiro);
  console.log(`     ${campos.length} campos`);
  console.log('');
  console.log('     campos que interessam ao login e ao espelho:');
  for (const campo of campos.filter((c) => DE_INTERESSE.test(c))) {
    console.log(`       ${campo.padEnd(28)} ${descrever(primeiro[campo])}`);
  }
  console.log('');
  console.log('     todos os campos:');
  console.log(`       ${campos.join(', ')}`);
}

async function main(): Promise<void> {
  if (!BASE) {
    throw new Error(
      'IXC_BASE_URL esta vazio no .env. Exemplo:\n' +
        '  IXC_BASE_URL=https://ixc.seuprovedor.com.br/webservice/v1',
    );
  }
  if (!TOKEN || TOKEN.startsWith('coloque')) {
    throw new Error('IXC_TOKEN esta vazio (ou ainda e o texto de exemplo) no .env.');
  }

  console.log('');
  console.log(`  IXC em ${BASE}`);
  console.log('  Somente leitura: este script nao grava nada no seu IXC.');

  const tabelas = process.argv.slice(2);
  for (const t of tabelas.length > 0 ? tabelas : ['cliente', 'cliente_contrato', 'radusuarios']) {
    await explorar(t);
  }
  console.log('');
}

main().catch((erro: unknown) => {
  console.error('');
  console.error(erro instanceof Error ? erro.message : erro);
  console.error('');
  process.exit(1);
});
