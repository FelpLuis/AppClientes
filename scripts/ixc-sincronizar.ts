/**
 * Espelha no Postgres os clientes e contratos ATIVOS do IXC (§4.5).
 *
 *   pnpm ixc:sincronizar                # simula: le o IXC, nao grava nada
 *   pnpm ixc:sincronizar --aplicar      # grava
 *   pnpm ixc:sincronizar --limite 50    # so os 50 primeiros, para a primeira rodada
 *
 * O IXC continua sendo a fonte da verdade; isto aqui e copia somente-leitura, que
 * existe para o app nao depender do ERP estar no ar a cada tela. A copia NAO inclui
 * senha: a conferencia da credencial acontece no IXC a cada login, por decisao do
 * negocio (ver `central.real.ts` e `docs/PROGRESSO.md`).
 *
 * Roda como DONO do banco. O papel da aplicacao nao tem UPDATE em `customers`
 * (migration 015) justamente para que manter o espelho seja trabalho deste script,
 * e nao efeito colateral de um request.
 *
 * **Nao imprime dado pessoal.** Conta quantos entraram, quantos mudaram e quantos
 * foram recusados, e diz o motivo da recusa — nunca o nome nem o documento.
 */
import 'dotenv/config';
import { prismaDono } from '../packages/db/src/client';
import { encryptField, hashDoc, paraBytes } from '../packages/db/src/crypto';
import { carregarConfig } from '../apps/api/src/config/config';
import { IxcHttp } from '../apps/api/src/integracoes/ixc.http';

const APLICAR = process.argv.includes('--aplicar');
const LIMITE = (() => {
  const i = process.argv.indexOf('--limite');
  return i >= 0 ? Number(process.argv[i + 1]) : Infinity;
})();

const texto = (v: unknown): string => String(v ?? '').trim();
const digitos = (v: unknown): string => texto(v).replace(/\D/g, '');

/**
 * Data do IXC. O MySQL de baixo grava data vazia como `0000-00-00`, que chega aqui
 * como texto preenchido — e "preenchido" era o que decidia se o contrato estava
 * cancelado. Sem esta normalizacao, a base inteira entrava como cancelada e o
 * `new Date()` de uma data zerada quebrava a gravacao.
 */
/**
 * O plano como o cliente contratou, de `cliente_contrato.contrato`. Os asteriscos do
 * fim são marcação interna do IXC (o portal do NOC tira do mesmo jeito) e não fazem
 * parte do nome.
 */
function nomeDoPlanoNoIxc(contrato: ContratoIxc): string | null {
  const nome = texto(contrato.contrato).replace(/\*+$/, '').trim();
  return nome ? nome.slice(0, 200) : null;
}

function data(v: unknown): Date | null {
  const s = texto(v);
  if (!s || s.startsWith('0000-00-00')) return null;
  // `dd/mm/aaaa` aparece em base migrada; o construtor de Date leria como mes/dia.
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  const d = br ? new Date(`${br[3]}-${br[2]}-${br[1]}`) : new Date(s.replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? null : d;
}

interface ClienteIxc {
  id?: string;
  razao?: string;
  fantasia?: string;
  cnpj_cpf?: string;
  tipo_pessoa?: string;
  email?: string;
  telefone?: string;
  telefone_celular?: string;
  whatsapp?: string;
  endereco?: string;
  numero?: string;
  bairro?: string;
  cidade?: string;
  ativo?: string;
}

interface ContratoIxc {
  id?: string;
  id_cliente?: string;
  status?: string;
  status_internet?: string;
  data_ativacao?: string;
  data_cancelamento?: string;
  id_produto?: string;
  /** Nome do plano como cadastrado no contrato. */
  contrato?: string;
  valor?: string;
  endereco?: string;
  numero?: string;
  bairro?: string;
  cidade?: string;
}

/**
 * `status_internet` do IXC, traduzido para o vocabulario do nosso dominio.
 *
 *   A  ativo          CM bloqueio manual        CA bloqueio automatico (atraso)
 *   D  desativado     FA financeiro em atraso
 *
 * Bloqueio automatico e atraso viram inadimplencia; bloqueio manual vira contrato
 * bloqueado sem acusar ninguem de nao pagar, porque o motivo pode ser outro.
 */
function traduzirContrato(c: ContratoIxc): { status: string; inadimplente: boolean } {
  const s = texto(c.status_internet).toUpperCase();
  if (data(c.data_cancelamento) !== null || texto(c.status).toUpperCase() === 'I') {
    return { status: 'cancelado', inadimplente: false };
  }
  if (s === 'CA' || s === 'FA') return { status: 'bloqueado', inadimplente: true };
  if (s === 'CM' || s === 'D') return { status: 'bloqueado', inadimplente: false };
  return { status: 'ativo', inadimplente: false };
}

function endereco(r: { endereco?: string; numero?: string; bairro?: string; cidade?: string }): string {
  return [
    [texto(r.endereco), texto(r.numero)].filter(Boolean).join(', '),
    texto(r.bairro),
    texto(r.cidade),
  ]
    .filter(Boolean)
    .join(' - ');
}

/** Paginacao ate acabar. `rp` alto porque sao ~milhares de linhas, nao milhoes. */
async function baixarTudo<T>(http: IxcHttp, tabela: string): Promise<T[]> {
  const tudo: T[] = [];
  for (let pagina = 1; ; pagina += 1) {
    const { registros, total } = await http.listar<T>({
      tabela,
      campo: 'id',
      valor: '0',
      operador: '>',
      pagina,
      porPagina: 500,
      // Sincronizacao tem paciencia que login nao tem: 60 s por pagina.
      timeoutMs: 60_000,
    });
    tudo.push(...registros);
    process.stdout.write(`\r  ${tabela}: ${tudo.length}/${total}   `);
    if (registros.length === 0 || tudo.length >= total) break;
  }
  process.stdout.write('\n');
  return tudo;
}

async function main(): Promise<void> {
  const cfg = carregarConfig();
  if (!cfg.IXC_BASE_URL || !cfg.IXC_TOKEN) {
    throw new Error('Faltam IXC_BASE_URL e IXC_TOKEN no .env.');
  }

  const http = new IxcHttp();
  const db = prismaDono();

  console.log('');
  console.log(`  IXC em ${new URL(cfg.IXC_BASE_URL).host}`);
  console.log(APLICAR ? '  MODO: aplicar (grava no Postgres)' : '  MODO: simulacao (nao grava nada)');
  console.log('');

  const clientes = await baixarTudo<ClienteIxc>(http, 'cliente');
  const contratos = await baixarTudo<ContratoIxc>(http, 'cliente_contrato');

  const contratosPorCliente = new Map<string, ContratoIxc[]>();
  for (const c of contratos) {
    const chave = texto(c.id_cliente);
    if (!chave) continue;
    const lista = contratosPorCliente.get(chave);
    if (lista) lista.push(c);
    else contratosPorCliente.set(chave, [c]);
  }

  const conta = {
    criados: 0,
    atualizados: 0,
    contratos: 0,
    semDocumento: 0,
    inativos: 0,
    documentoRepetido: 0,
    semContrato: 0,
  };

  let processados = 0;
  for (const cliente of clientes) {
    if (processados >= LIMITE) break;

    // Inativo no IXC nao entra: ele existe no cadastro, mas nao e assinante hoje,
    // e o app nao tem o que mostrar para ele.
    if (texto(cliente.ativo).toUpperCase() === 'N') {
      conta.inativos += 1;
      continue;
    }

    const doc = digitos(cliente.cnpj_cpf);
    if (doc.length !== 11 && doc.length !== 14) {
      conta.semDocumento += 1;
      continue;
    }

    const ixcId = texto(cliente.id);
    const meusContratos = contratosPorCliente.get(ixcId) ?? [];
    if (meusContratos.length === 0) conta.semContrato += 1;

    processados += 1;
    const ehEmpresa = doc.length === 14;
    const nome = texto(cliente.razao) || texto(cliente.fantasia) || 'Cliente';
    const tel = texto(cliente.telefone_celular) || texto(cliente.whatsapp) || texto(cliente.telefone);
    const end = endereco(cliente);

    const dados = {
      docType: ehEmpresa ? 'CNPJ' : 'CPF',
      docHash: paraBytes(hashDoc(doc)),
      docEnc: paraBytes(encryptField(doc)),
      name: nome,
      emailEnc: texto(cliente.email) ? paraBytes(encryptField(texto(cliente.email))) : null,
      phoneEnc: tel ? paraBytes(encryptField(tel)) : null,
      addressEnc: end ? paraBytes(encryptField(end)) : null,
      syncedAt: new Date(),
      centralLogin: doc,
      centralSyncedAt: new Date(),
    };

    const jaExiste = await db.customer.findFirst({
      where: { OR: [{ ixcId: BigInt(ixcId) }, { docHash: dados.docHash }] },
      select: { id: true, ixcId: true },
    });

    if (!APLICAR) {
      if (jaExiste) conta.atualizados += 1;
      else conta.criados += 1;
      conta.contratos += meusContratos.length;
      continue;
    }

    try {
      const salvo = jaExiste
        ? await db.customer.update({
            where: { id: jaExiste.id },
            // `docHash` fica de fora do update: ele e a identidade da linha, e
            // trocar identidade em upsert e como apagar o cliente e criar outro
            // com o mesmo id — o historico de chamados seguiria o id antigo.
            data: { ...dados, docHash: undefined, ixcId: BigInt(ixcId) },
            select: { id: true },
          })
        : await db.customer.create({
            data: { ...dados, ixcId: BigInt(ixcId) },
            select: { id: true },
          });

      if (jaExiste) conta.atualizados += 1;
      else conta.criados += 1;

      for (const contrato of meusContratos) {
        const { status, inadimplente } = traduzirContrato(contrato);
        const endContrato = endereco(contrato) || end;
        const idContrato = texto(contrato.id);
        if (!idContrato) continue;
        const nomeDoPlano = nomeDoPlanoNoIxc(contrato);

        await db.contract.upsert({
          where: { ixcContractId: BigInt(idContrato) },
          create: {
            customerId: salvo.id,
            ixcContractId: BigInt(idContrato),
            status,
            isDelinquent: inadimplente,
            ixcPlanName: nomeDoPlano,
            addressEnc: endContrato ? paraBytes(encryptField(endContrato)) : null,
            activatedAt: data(contrato.data_ativacao),
          },
          update: {
            status,
            isDelinquent: inadimplente,
            ixcPlanName: nomeDoPlano,
            addressEnc: endContrato ? paraBytes(encryptField(endContrato)) : null,
            syncedAt: new Date(),
          },
        });
        conta.contratos += 1;
      }
    } catch (erro) {
      // Dois clientes do IXC com o mesmo documento existem (pessoa que virou
      // empresa, cadastro duplicado). `doc_hash` e unico aqui de proposito, entao
      // o segundo e contado e seguimos — parar a sincronizacao inteira por causa
      // de um cadastro duplicado seria pior.
      const e = erro as { code?: string };
      if (e.code === 'P2002') conta.documentoRepetido += 1;
      else throw erro;
    }
  }

  console.log('');
  console.log(`  clientes no IXC        ${clientes.length}`);
  console.log(`  contratos no IXC       ${contratos.length}`);
  console.log('');
  console.log(`  criados                ${conta.criados}`);
  console.log(`  atualizados            ${conta.atualizados}`);
  console.log(`  contratos espelhados   ${conta.contratos}`);
  console.log('');
  console.log(`  pulados: inativos      ${conta.inativos}`);
  console.log(`           sem documento ${conta.semDocumento}`);
  console.log(`           doc repetido  ${conta.documentoRepetido}`);
  console.log(`  clientes sem contrato  ${conta.semContrato}`);
  console.log('');
  if (!APLICAR) console.log('  Nada foi gravado. Rode de novo com --aplicar.');
  console.log('');

  await db.$disconnect();
}

main().catch((erro: unknown) => {
  console.error('');
  console.error(erro instanceof Error ? erro.message : erro);
  console.error('');
  process.exit(1);
});
