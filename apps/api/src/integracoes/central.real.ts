import { createHash } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { Disjuntor, REGRA_PADRAO } from './disjuntor';
import { IxcAcoes } from './ixc.acoes';
import { IxcHttp } from './ixc.http';
import {
  FalhaDeIntegracao,
  type CentralPort,
  type ClienteDaCentral,
  type ResultadoDaTrocaDeSenha,
} from './portas';

/** O que o `cliente` do IXC devolve e nos interessa. Tudo chega como texto. */
interface ClienteNoIxc {
  id?: string;
  razao?: string;
  fantasia?: string;
  cnpj_cpf?: string;
  tipo_pessoa?: string;
  senha?: string;
  /** Bandeira do IXC: `S` quando `senha` está em md5. */
  senha_hotsite_md5?: string;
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

const soDigitos = (v: string | undefined): string => String(v ?? '').replace(/\D/g, '');
const texto = (v: string | undefined): string => String(v ?? '').trim();

/** `50503680818` → `505.036.808-18`; CNPJ → `12.345.678/0001-90`. */
function formatarDocumento(doc: string): string {
  return doc.length === 11
    ? doc.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')
    : doc.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
}

/**
 * Conferência da senha da Central contra o IXC de verdade, a cada entrada.
 *
 * **O formato da senha no IXC não é escolha nossa.** Bases diferentes guardam o
 * mesmo campo de jeitos diferentes — md5, sha1 ou texto puro, dependendo da versão
 * e de como o cadastro foi migrado. Em vez de fixar um e entregar "senha não
 * confere" para todo mundo no dia da demonstração, a comparação olha para a FORMA
 * do valor guardado e usa a correspondente. É a mesma defesa que o coletor do NOC
 * já faz com os campos de velocidade do RADIUS, pelo mesmo motivo.
 *
 * Comparação em tempo constante nos três casos: `timingSafeEqual` sobre o digest.
 * Comparar com `===` vazaria, pelo relógio, quantos caracteres iniciais acertaram.
 *
 * O que fica registrado quando a senha não confere é "não conferiu" — nunca o que
 * foi digitado, nem o que estava guardado no IXC.
 */
@Injectable()
export class CentralRealNoIxc implements CentralPort {
  private readonly logger = new Logger('central-ixc');
  // Disjuntor próprio: o login não pode ficar refém do circuito que a consulta de
  // situação financeira abriu, nem o contrário.
  private readonly disjuntor = new Disjuntor('ixc');
  /** Escrita com tempo próprio, como o desbloqueio: o fetch corta em 20 s, este logo depois. */
  private readonly disjuntorDeEscrita = new Disjuntor('ixc', { ...REGRA_PADRAO, timeoutMs: 25_000 });

  constructor(
    private readonly http: IxcHttp,
    private readonly acoes: IxcAcoes,
  ) {}

  async autenticar(documento: string, senha: string): Promise<ClienteDaCentral | null> {
    const doc = soDigitos(documento);

    return this.disjuntor.executar('central', async () => {
      const cliente = await this.procurar(doc);
      if (!cliente) return null;

      if (!this.senhaConfere(cliente, senha)) {
        this.logger.warn({ ixcId: texto(cliente.id) }, 'senha da central nao confere');
        return null;
      }

      // Cliente inativo no IXC não entra. Ele ainda existe no cadastro, e deixar
      // entrar abriria chamado de quem já não é assinante.
      if (texto(cliente.ativo).toUpperCase() === 'N') {
        this.logger.warn({ ixcId: texto(cliente.id) }, 'cliente inativo no IXC');
        return null;
      }

      const endereco = [
        [texto(cliente.endereco), texto(cliente.numero)].filter(Boolean).join(', '),
        texto(cliente.bairro),
        texto(cliente.cidade),
      ]
        .filter(Boolean)
        .join(' - ');

      return {
        ixcId: texto(cliente.id),
        nome: texto(cliente.razao) || texto(cliente.fantasia),
        documento: doc,
        email: texto(cliente.email) || null,
        telefone:
          texto(cliente.telefone_celular) || texto(cliente.whatsapp) || texto(cliente.telefone) || null,
        endereco: endereco || null,
        // `tipo_pessoa` costuma ser J/F, mas o documento é o que não mente.
        ehEmpresa: doc.length === 14 || texto(cliente.tipo_pessoa).toUpperCase() === 'J',
      };
    });
  }

  /**
   * Troca a senha da Central: confere a atual, regrava o cadastro, relê e confere a
   * nova. O que prova a troca é a releitura, não o "sucesso" do PUT.
   *
   * O PUT do IXC substitui o registro inteiro, então o corpo é o registro que a
   * busca acabou de devolver — **todos** os campos, não só os que a interface
   * `ClienteNoIxc` declara — com só a `senha` trocada.
   *
   * Se a releitura mostrar uma senha que não é nem a nova nem a antiga (o IXC
   * gravou outra coisa, por exemplo cortando a senha num campo curto), a antiga
   * volta para o lugar. Sem isso o cliente sairia da tela sem conseguir entrar com
   * nenhuma das duas.
   */
  async trocarSenha(
    documento: string,
    senhaAtual: string,
    senhaNova: string,
  ): Promise<ResultadoDaTrocaDeSenha> {
    const doc = soDigitos(documento);
    const antes = await this.disjuntor.executar('central-senha', () => this.procurar(doc));

    // Sem cadastro ou inativo, com o cliente logado, é cadastro mexido no IXC depois
    // da entrada. Para a tela, é o mesmo "não confere" da senha errada.
    if (!antes || texto(antes.ativo).toUpperCase() === 'N' || !conferirSenhaDoIxc(antes, senhaAtual)) {
      return 'senha_atual_nao_confere';
    }

    const ixcId = texto(antes.id);
    let resposta: { ok: boolean; mensagem: string } | null = null;
    try {
      resposta = await this.disjuntorDeEscrita.executar('central-senha', () =>
        this.acoes.regravarCliente(ixcId, { ...antes, senha: senhaNoFormatoDoIxc(antes, senhaNova) }),
      );
    } catch (erro) {
      if (!(erro instanceof FalhaDeIntegracao)) throw erro;
      // Recusa e circuito aberto garantem que nada foi gravado. Tempo esgotado e
      // rede caída, não: o IXC pode ter gravado. Quem decide é a releitura.
      if (erro.tipo !== 'timeout' && erro.tipo !== 'indisponivel') throw erro;
    }

    if (resposta && !resposta.ok) {
      // O texto do IXC é validação de cadastro ("campo X obrigatório"), sem a senha.
      this.logger.warn({ ixcId, mensagem: resposta.mensagem }, 'IXC recusou a troca de senha');
      throw new FalhaDeIntegracao('ixc', 'recusado', 'IXC cliente: troca de senha recusada');
    }

    let depois: ClienteNoIxc | null;
    try {
      depois = await this.disjuntor.executar('central-senha', () => this.procurarPorId(ixcId));
    } catch {
      this.logger.error({ ixcId }, 'troca de senha sem releitura: estado incerto no IXC');
      return 'incerta';
    }

    if (depois && conferirSenhaDoIxc(depois, senhaNova)) {
      this.logger.log({ ixcId }, 'senha da central trocada');
      return 'trocada';
    }
    if (depois && conferirSenhaDoIxc(depois, senhaAtual)) {
      // Nada mudou: ou o PUT não chegou, ou o IXC disse "sucesso" sem gravar.
      this.logger.warn({ ixcId, respondeu: resposta !== null }, 'senha da central nao mudou');
      throw new FalhaDeIntegracao('ixc', resposta ? 'recusado' : 'timeout', 'IXC cliente: senha nao mudou');
    }

    this.logger.error({ ixcId }, 'senha gravada no IXC nao confere com a nova; restaurando a anterior');
    try {
      const restaurada = await this.disjuntorDeEscrita.executar('central-senha', () =>
        this.acoes.regravarCliente(ixcId, {
          ...(depois ?? antes),
          senha: antes.senha,
          senha_hotsite_md5: antes.senha_hotsite_md5,
        }),
      );
      if (!restaurada.ok) throw new Error(restaurada.mensagem);
    } catch {
      this.logger.error({ ixcId }, 'restauracao da senha anterior falhou: cliente precisa do suporte');
      return 'incerta';
    }
    throw new FalhaDeIntegracao('ixc', 'recusado', 'IXC cliente: senha gravada diferente; anterior restaurada');
  }

  private async procurarPorId(ixcId: string): Promise<ClienteNoIxc | null> {
    const { registros } = await this.http.listar<ClienteNoIxc>({
      tabela: 'cliente',
      campo: 'id',
      valor: ixcId,
      porPagina: 1,
    });
    return registros.find((r) => texto(r.id) === ixcId) ?? null;
  }

  /**
   * Acha o cliente pelo documento.
   *
   * O `cnpj_cpf` chega **formatado** nesta base (`505.036.808-18`), então a busca
   * exata pelo texto formatado é a que acerta. A segunda tentativa, com os dígitos
   * e `like`, cobre base que grava cru — descobrir a forma na hora custa uma
   * requisição a mais só quando a primeira não acha, e vale mais que fixar um
   * formato e o login parar de funcionar numa migração de cadastro.
   */
  private async procurar(doc: string): Promise<ClienteNoIxc | null> {
    for (const tentativa of [
      { valor: formatarDocumento(doc), operador: '=' as const },
      { valor: doc, operador: 'L' as const },
    ]) {
      const { registros } = await this.http.listar<ClienteNoIxc>({
        tabela: 'cliente',
        campo: 'cnpj_cpf',
        valor: tentativa.valor,
        operador: tentativa.operador,
        porPagina: 20,
      });
      // A conferência final é sempre sobre os dígitos: o `like` aceitaria um
      // documento que apenas contém o outro.
      const achado = registros.find((r) => soDigitos(r.cnpj_cpf) === doc);
      if (achado) return achado;
    }
    return null;
  }

  /**
   * Compara o que o cliente digitou com o que o IXC guarda.
   *
   * **Neste IXC a senha vem em texto puro.** Não é escolha nossa e não dá para
   * consertar daqui; o que dá é não piorar: ela não é gravada, não entra em log e
   * não entra no `audit_log`. A bandeira `senha_hotsite_md5` manda quando o valor
   * está em md5; sem ela, a forma do valor decide, porque base migrada guarda o
   * mesmo campo de jeitos diferentes.
   */
  private senhaConfere(cliente: ClienteNoIxc, digitada: string): boolean {
    return conferirSenhaDoIxc(cliente, digitada);
  }
}

/**
 * Fora da classe para ter teste próprio: é a linha de código que decide quem entra.
 *
 * Só a comparação de HASH ignora maiúsculas — hex é hex, e `A1B2` e `a1b2` são o
 * mesmo digest. Senha em texto puro compara exatamente como foi digitada: a versão
 * anterior disto normalizava os dois lados e deixava `Senha123` entrar como
 * `senha123`, jogando fora a diferença entre maiúscula e minúscula de toda senha
 * da base.
 */
export function conferirSenhaDoIxc(
  cliente: { senha?: string; senha_hotsite_md5?: string },
  digitada: string,
): boolean {
  const guardada = texto(cliente.senha);
  if (!guardada || digitada === '') return false;

  const forma = formaDaSenha(cliente);
  if (forma === 'texto') return igualEmTempoConstante(digitada, guardada);
  return igualEmTempoConstante(createHash(forma).update(digitada).digest('hex'), guardada.toLowerCase());
}

/**
 * A senha nova no MESMO formato da que está guardada. Gravar texto puro num
 * cadastro marcado como md5 faria a Central (e o nosso login) comparar o md5 do
 * que o cliente digita com o texto — e ninguém entraria mais.
 */
export function senhaNoFormatoDoIxc(
  cliente: { senha?: string; senha_hotsite_md5?: string },
  nova: string,
): string {
  const forma = formaDaSenha(cliente);
  return forma === 'texto' ? nova : createHash(forma).update(nova).digest('hex');
}

/** A bandeira `senha_hotsite_md5` manda; sem ela, a forma do valor guardado decide. */
function formaDaSenha(cliente: { senha?: string; senha_hotsite_md5?: string }): 'md5' | 'sha1' | 'texto' {
  const guardada = texto(cliente.senha);
  if (texto(cliente.senha_hotsite_md5).toUpperCase() === 'S' || /^[0-9a-f]{32}$/i.test(guardada)) {
    return 'md5';
  }
  return /^[0-9a-f]{40}$/i.test(guardada) ? 'sha1' : 'texto';
}

function igualEmTempoConstante(a: string, b: string): boolean {
  // Digest dos dois lados antes de comparar: `timingSafeEqual` exige o mesmo
  // tamanho, e comparar o tamanho antes já vazaria o tamanho da senha.
  const da = createHash('sha256').update(a).digest();
  const db = createHash('sha256').update(b).digest();
  let diferenca = 0;
  for (let i = 0; i < da.length; i += 1) diferenca |= da[i]! ^ db[i]!;
  return diferenca === 0;
}
