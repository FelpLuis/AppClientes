/**
 * Gera as classes Dart do app a partir dos contratos Zod.
 *
 *   pnpm gerar:modelos
 *
 * Por que existe: escrever o modelo a mao nos dois lados e como backend e app
 * divergem. O backend renomeia `protocolo` para `protocol`, o Dart continua
 * compilando, e o erro so aparece no aparelho de alguem. Aqui a fonte e uma so —
 * `packages/contracts` — e o Dart e derivado dela.
 *
 * O gerador e deliberadamente limitado: objeto, enum de string, lista, uniao
 * discriminada por `tipo` e os primitivos. Qualquer coisa fora disso ele recusa em vez
 * de adivinhar, porque um modelo adivinhado errado e pior que um erro de geracao.
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { jsonSchemaDosContratos } from '../packages/contracts/src/registro';

type Schema = Record<string, any>;

const SAIDA = resolve(__dirname, '..', 'apps', 'mobile', 'lib', 'dados', 'contratos.g.dart');

/** Nomes bons para conjuntos de valores que aparecem em vários contratos. */
const ENUMS_CONHECIDOS: { valores: string[]; nome: string }[] = [
  { valores: ['vendas', 'indicacoes', 'suporte', 'financeiro', 'sac', 'cancelamento'], nome: 'Canal' },
  { valores: ['aberto', 'em_atendimento', 'aguardando_cliente', 'fechado'], nome: 'StatusChamado' },
  { valores: ['elogio', 'sugestao', 'insatisfacao'], nome: 'SubtipoSac' },
  { valores: ['customer', 'staff', 'ai', 'system'], nome: 'Remetente' },
  { valores: ['texto', 'midia', 'sistema', 'cartao_acao'], nome: 'TipoMensagem' },
  { valores: ['android', 'ios', 'web'], nome: 'Plataforma' },
  { valores: ['CPF', 'CNPJ'], nome: 'TipoDocumento' },
  { valores: ['ok', 'degradado'], nome: 'StatusSaude' },
  { valores: ['ativo', 'bloqueado', 'suspenso', 'cancelado'], nome: 'StatusContrato' },
  { valores: ['reboot', 'wifi_password', 'wifi_ssid', 'diagnostico'], nome: 'AcaoDeAparelho' },
  { valores: ['queued', 'running', 'done', 'failed', 'timeout'], nome: 'StatusDaAcao' },
];

const classes = new Map<string, string>();
const enums = new Map<string, string[]>();
/** Assinatura estrutural -> nome da classe, para não gerar a mesma forma duas vezes. */
const porAssinatura = new Map<string, string>();

const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Assinatura estrutural do schema, com as chaves em ordem.
 *
 * Nao use `JSON.stringify(s, Object.keys(s).sort())`: o segundo argumento do
 * stringify e um FILTRO de nomes de propriedade, aplicado em todos os niveis. O
 * resultado apagava os campos aninhados e fazia schemas diferentes colidirem —
 * `redis` acabava recebendo a classe gerada para `postgres`.
 */
function assinatura(valor: unknown): string {
  if (Array.isArray(valor)) return `[${valor.map(assinatura).join(',')}]`;
  if (valor !== null && typeof valor === 'object') {
    const entradas = Object.entries(valor as Record<string, unknown>).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    return `{${entradas.map(([k, v]) => `${JSON.stringify(k)}:${assinatura(v)}`).join(',')}}`;
  }
  return JSON.stringify(valor) ?? 'null';
}

function nomeDoEnum(valores: string[], sugerido: string): string {
  const conhecido = ENUMS_CONHECIDOS.find(
    (e) => e.valores.length === valores.length && e.valores.every((v) => valores.includes(v)),
  );
  return conhecido?.nome ?? sugerido;
}

/** Identificador Dart a partir de um valor de enum (`em_atendimento` -> `emAtendimento`). */
function comoIdentificador(valor: string): string {
  const limpo = valor.replace(/[^A-Za-z0-9_.]/g, '_').replace(/\./g, '_');
  const camel = limpo.replace(/_([a-z0-9])/g, (_m, c: string) => c.toUpperCase());
  const inicial = camel.charAt(0).toLowerCase() + camel.slice(1);
  return /^[0-9]/.test(inicial) ? `v${inicial}` : inicial;
}

interface Campo {
  nome: string;
  tipo: string;
  obrigatorio: boolean;
  deJson: string;
  paraJson: string;
}

/** Devolve o tipo Dart do schema, registrando classe ou enum quando precisar. */
function tipoDart(s: Schema, nomeSugerido: string): string {
  if (s.$ref) {
    // Os contratos saem inline ($refStrategy: 'none'). Um $ref aqui significa que a
    // geracao mudou — e adivinhar o nome pelo ultimo segmento do caminho ja produziu
    // uma classe chamada 'postgres'. Melhor parar do que gerar codigo errado.
    throw new Error(`Referencia inesperada em "${nomeSugerido}": ${String(s.$ref)}`);
  }

  if (Array.isArray(s.enum) && s.type === 'string') {
    if (s.enum.length === 1) return 'String'; // discriminante de união, não vira enum
    const nome = nomeDoEnum(s.enum as string[], nomeSugerido);
    enums.set(nome, s.enum as string[]);
    return nome;
  }

  switch (s.type) {
    case 'string':
      return s.format === 'date-time' ? 'DateTime' : 'String';
    case 'integer':
      return 'int';
    case 'number':
      return 'double';
    case 'boolean':
      return 'bool';
    case 'array':
      return `List<${tipoDart(s.items as Schema, `${nomeSugerido}Item`)}>`;
    case 'object': {
      if (!s.properties) return 'Map<String, dynamic>';
      const chave = assinatura(s);
      const jaExiste = porAssinatura.get(chave);
      if (jaExiste) return jaExiste;
      gerarClasse(nomeSugerido, s);
      return nomeSugerido;
    }
    default:
      if (s.anyOf) {
        gerarUniao(nomeSugerido, s.anyOf as Schema[]);
        return nomeSugerido;
      }
      throw new Error(
        `Nao sei traduzir para Dart o schema de "${nomeSugerido}": ${JSON.stringify(s).slice(0, 160)}`,
      );
  }
}

function conversaoDeJson(tipo: string, expressao: string): string {
  if (tipo === 'DateTime') return `DateTime.parse(${expressao} as String)`;
  if (tipo === 'double') return `(${expressao} as num).toDouble()`;
  if (tipo === 'int') return `(${expressao} as num).toInt()`;
  if (['String', 'bool', 'Map<String, dynamic>'].includes(tipo)) return `${expressao} as ${tipo}`;
  if (tipo.startsWith('List<')) {
    const interno = tipo.slice(5, -1);
    return `(${expressao} as List<dynamic>).map((e) => ${conversaoDeJson(interno, 'e')}).toList()`;
  }
  if (enums.has(tipo)) return `${tipo}.deJson(${expressao} as String)`;
  return `${tipo}.deJson(${expressao} as Map<String, dynamic>)`;
}

function conversaoParaJson(tipo: string, expressao: string): string {
  if (tipo === 'DateTime') return `${expressao}.toIso8601String()`;
  if (['String', 'bool', 'int', 'double', 'Map<String, dynamic>'].includes(tipo)) return expressao;
  if (tipo.startsWith('List<')) {
    const interno = tipo.slice(5, -1);
    return `${expressao}.map((e) => ${conversaoParaJson(interno, 'e')}).toList()`;
  }
  return `${expressao}.paraJson()`;
}

function padraoDart(tipo: string, valor: unknown): string {
  if (tipo.startsWith('List<')) return 'const []';
  if (tipo === 'String') return JSON.stringify(valor ?? '');
  if (tipo === 'bool') return String(valor ?? false);
  if (tipo === 'int' || tipo === 'double') return String(valor ?? 0);
  if (tipo === 'Map<String, dynamic>') return 'const {}';
  throw new Error(`Nao sei escrever o valor padrao de ${tipo}`);
}

function camposDe(nomeDaClasse: string, s: Schema): Campo[] {
  const obrigatorios = new Set<string>((s.required as string[]) ?? []);

  return Object.entries(s.properties as Record<string, Schema>).map(([nome, prop]) => {
    const tipo = tipoDart(prop, `${nomeDaClasse}${maiuscula(nome)}`);
    // `nullable` do OpenAPI e campo ausente em `required` viram a mesma coisa em Dart:
    // um tipo anulavel. O app nao se beneficia da distincao.
    // Campo com `default` no schema nao e opcional: ele sempre tem valor. Tratar
    // `midias: []` como anulavel obrigaria toda a UI a escrever `?? const []`.
    const temPadrao = prop.default !== undefined;
    const obrigatorio = (obrigatorios.has(nome) || temPadrao) && prop.nullable !== true;
    const acesso = `json['${nome}']`;

    return {
      nome,
      tipo,
      obrigatorio,
      deJson: !obrigatorio
        ? `${acesso} == null ? null : ${conversaoDeJson(tipo, acesso)}`
        : temPadrao
          ? `${acesso} == null ? ${padraoDart(tipo, prop.default)} : ${conversaoDeJson(tipo, acesso)}`
          : conversaoDeJson(tipo, acesso),
      paraJson: obrigatorio
        ? conversaoParaJson(tipo, nome)
        : `${nome} == null ? null : ${conversaoParaJson(tipo, `${nome}!`)}`,
    };
  });
}

function gerarClasse(nome: string, s: Schema, extende?: string): void {
  if (classes.has(nome)) return;
  classes.set(nome, ''); // reserva o nome antes de descer, para aguentar recursao
  porAssinatura.set(assinatura(s), nome);

  const campos = camposDe(nome, s);
  const decl = campos
    .map((c) => `  final ${c.tipo}${c.obrigatorio ? '' : '?'} ${c.nome};`)
    .join('\n');
  const args = campos
    .map((c) => (c.obrigatorio ? `    required this.${c.nome},` : `    this.${c.nome},`))
    .join('\n');
  const leitura = campos.map((c) => `        ${c.nome}: ${c.deJson},`).join('\n');
  const escrita = campos.map((c) => `        '${c.nome}': ${c.paraJson},`).join('\n');
  const copia = campos
    .map((c) => `    ${c.tipo}? ${c.nome},`)
    .join('\n');
  const copiaCorpo = campos
    .map((c) => `        ${c.nome}: ${c.nome} ?? this.${c.nome},`)
    .join('\n');

  const heranca = extende ? ` extends ${extende}` : '';
  const anotacao = extende ? '  @override\n' : '';

  classes.set(
    nome,
    `class ${nome}${heranca} {
  const ${nome}({
${args}
  });

${decl}

  factory ${nome}.deJson(Map<String, dynamic> json) => ${nome}(
${leitura}
      );

${anotacao}  Map<String, dynamic> paraJson() => <String, dynamic>{
${escrita}
      };

  ${nome} copiarCom({
${copia}
  }) =>
      ${nome}(
${copiaCorpo}
      );
}`,
  );
}

/**
 * Uniao discriminada por `tipo` vira classe selada: o `switch` no app fica exaustivo e
 * o compilador cobra o caso novo quando o backend acrescentar um evento.
 */
function gerarUniao(nome: string, ramos: Schema[]): void {
  if (classes.has(nome)) return;
  classes.set(nome, '');

  const subclasses: { nome: string; valor: string }[] = [];

  for (const ramo of ramos) {
    const discriminante = ramo.properties?.tipo?.enum?.[0] as string | undefined;
    if (!discriminante) {
      throw new Error(`A uniao "${nome}" tem um ramo sem discriminante \`tipo\` constante.`);
    }
    const nomeDoRamo = `${nome}${maiuscula(comoIdentificador(discriminante))}`;
    gerarClasse(nomeDoRamo, ramo, nome);
    subclasses.push({ nome: nomeDoRamo, valor: discriminante });
  }

  const despacho = subclasses
    .map((s) => `      case '${s.valor}':\n        return ${s.nome}.deJson(json);`)
    .join('\n');

  classes.set(
    nome,
    `/// Uniao discriminada por \`tipo\`. Evento desconhecido vira [${nome}Desconhecido]
/// em vez de excecao: app antigo continua funcionando quando o servidor
/// acrescenta um tipo novo.
sealed class ${nome} {
  const ${nome}();

  Map<String, dynamic> paraJson();

  static ${nome} deJson(Map<String, dynamic> json) {
    switch (json['tipo'] as String?) {
${despacho}
      default:
        return ${nome}Desconhecido(json['tipo'] as String? ?? 'sem-tipo');
    }
  }
}

class ${nome}Desconhecido extends ${nome} {
  const ${nome}Desconhecido(this.tipo);
  final String tipo;

  @override
  Map<String, dynamic> paraJson() => <String, dynamic>{'tipo': tipo};
}`,
  );

}

/**
 * Nomes que o proprio enum gerado ja ocupa.
 *
 * Um valor de enum chamado `valor` gera `valor('valor')` ao lado de
 * `final String valor` — Dart recusa, e o erro aparece como dez linhas
 * incompreensiveis no arquivo GERADO, longe da causa. Melhor recusar aqui, dizendo
 * qual contrato mudar.
 */
const NOMES_OCUPADOS = new Set(['valor', 'values', 'index', 'deJson', 'paraJson', 'hashCode', 'runtimeType', 'toString', 'name']);

function gerarEnum(nome: string, valores: string[]): string {
  for (const v of valores) {
    const identificador = comoIdentificador(v);
    if (NOMES_OCUPADOS.has(identificador)) {
      throw new Error(
        `O enum ${nome} tem o valor '${v}', que vira o identificador Dart '${identificador}' — ` +
          `ja usado pelo proprio enum gerado.\n` +
          `  Renomeie o valor no contrato (packages/contracts) e no CHECK do banco.\n` +
          `  Nomes ocupados: ${[...NOMES_OCUPADOS].join(', ')}.`,
      );
    }
  }

  const membros = valores
    .map((v) => `  ${comoIdentificador(v)}('${v}')`)
    .join(',\n');

  return `enum ${nome} {
${membros};

  const ${nome}(this.valor);
  final String valor;

  static ${nome} deJson(String valor) => values.firstWhere(
        (e) => e.valor == valor,
        // Valor novo vindo do servidor nao pode derrubar o app: cai no primeiro e o
        // chamador decide o que fazer. A alternativa seria uma excecao no meio da tela.
        orElse: () => values.first,
      );

  String paraJson() => valor;
}`;
}

function main(): void {
  const contratos = jsonSchemaDosContratos();

  // Registramos a assinatura de cada contrato de primeiro nivel ANTES de gerar, para
  // que uma forma repetida dentro de outro contrato (a midia dentro da mensagem, por
  // exemplo) reaproveite a classe nomeada em vez de virar uma classe anonima.
  for (const [nome, schema] of Object.entries(contratos)) {
    const s = schema as Schema;
    if (s.type === 'object' && s.properties) porAssinatura.set(assinatura(s), nome);
  }

  // A geracao chama gerarClasse/gerarUniao direto, e nao tipoDart: tipoDart consulta
  // porAssinatura e devolveria o nome ja registrado sem gerar corpo nenhum.
  for (const [nome, schema] of Object.entries(contratos)) {
    const s = schema as Schema;
    if (s.anyOf) {
      gerarUniao(nome, s.anyOf as Schema[]);
    } else if (s.type === 'object' && s.properties) {
      gerarClasse(nome, s);
    } else {
      console.warn(`  aviso: contrato ${nome} nao e objeto nem uniao; ignorado`);
    }
  }

  const cabecalho = `// GERADO POR scripts/gerar-modelos-dart.ts — NAO EDITE A MAO.
//
// Fonte: packages/contracts (schemas Zod). Para mudar um campo, mude o contrato e
// rode \`pnpm gerar:modelos\`. Editar aqui e como as duas pontas divergem.
//
// ignore_for_file: unnecessary_cast, prefer_const_constructors
// ignore_for_file: prefer_null_aware_operators, use_null_aware_elements

`;

  const corpo = [
    ...[...enums.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([n, v]) => gerarEnum(n, v)),
    ...[...classes.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, c]) => c),
  ].join('\n\n');

  writeFileSync(SAIDA, `${cabecalho}${corpo}\n`, 'utf8');

  console.log('');
  console.log(`  ${classes.size} classes e ${enums.size} enums`);
  console.log(`  ${SAIDA.replace(process.cwd(), '.')}`);
  console.log('');
}

main();
