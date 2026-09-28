'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AtendenteDoConsole, CriarPapel, PapelDoConsole } from '@updown/contracts';
import {
  CATALOGO_DE_PERMISSOES,
  canalAtendimento,
  permite,
  podeAdministrarContas,
} from '@updown/contracts';
import { Cabecalho } from '../../componentes/cabecalho';
import { api, ErroDaApi, sessaoGuardada } from '../../lib/api';
import { ROTULO_CANAL } from '../../lib/formato';

/**
 * Contas do console (§6.1, §6.2).
 *
 * Quem entra aqui dentro lê a conversa dos assinantes do departamento do papel dele
 * e, com a permissão certa, revela documento e libera sinal. Então a tela mostra, em
 * cada linha, **o que aquela conta pode fazer e de quem** — e não só o nome bonito do
 * papel. "Supervisor de atendimento" não diz que a pessoa lê o documento de qualquer
 * cliente; `doc.reveal` diz. E "Atendente de suporte" não diz que ela não alcança a
 * fila do financeiro; o departamento na linha diz.
 *
 * As recusas que protegem o console (último administrador, mexer em si mesmo) moram
 * na API, não aqui: botão escondido volta com um `curl`. A tela esconde o que não
 * adianta tentar e explica por quê, o que é outra coisa.
 */
export default function Usuarios() {
  const [contas, setContas] = useState<AtendenteDoConsole[]>([]);
  const [papeis, setPapeis] = useState<PapelDoConsole[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [criando, setCriando] = useState(false);

  const souAdministrador = podeAdministrarContas(sessaoGuardada()?.atendente.permissoes ?? []);

  const carregar = useCallback(async () => {
    try {
      const [c, p] = await Promise.all([api.contas(), api.papeisDoConsole()]);
      setContas(c);
      setPapeis(p);
      setErro(null);
    } catch (e) {
      setErro(e instanceof ErroDaApi ? e.message : 'Não deu para carregar as contas.');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function executar(
    id: string,
    acao: () => Promise<unknown>,
    textoDeSucesso: string,
  ): Promise<boolean> {
    setOcupado(id);
    setErro(null);
    setAviso(null);
    try {
      await acao();
      // Recarrega tudo em vez de remendar a lista: suspender alguém muda a contagem
      // de contas ativas por papel, que é o que avisa sobre o último administrador.
      await carregar();
      setAviso(textoDeSucesso);
      return true;
    } catch (e) {
      setErro(e instanceof ErroDaApi ? e.message : 'Não deu certo. Tente de novo.');
      return false;
    } finally {
      setOcupado(null);
    }
  }

  return (
    <>
      <Cabecalho />
      <main id="conteudo" className="mx-auto max-w-6xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Contas do console</h1>
            <p className="mt-1 max-w-2xl text-sm" style={{ color: 'var(--texto-suave)' }}>
              O papel decide duas coisas: <strong>o que</strong> a conta pode fazer e{' '}
              <strong>de quem</strong> — só a fila dos departamentos dela. Toda alteração
              desta tela entra na cadeia de auditoria com autor, horário e o antes e o depois.
            </p>
          </div>

          {souAdministrador && !criando && (
            <button
              onClick={() => setCriando(true)}
              className="alvo rounded px-4 py-2 text-sm font-semibold text-white"
              style={{ background: 'var(--marca-vivid)' }}
            >
              Nova conta
            </button>
          )}
        </div>

        {!souAdministrador && (
          <p
            className="mt-4 rounded p-3 text-sm"
            style={{ background: 'var(--superficie-2)', color: 'var(--texto-suave)' }}
          >
            Seu perfil vê esta lista, mas não altera contas. Quem cria, promove e
            suspende é o administrador.
          </p>
        )}

        {erro && (
          <p
            className="mt-4 rounded p-3 text-sm"
            style={{ background: 'var(--perigo-fundo)', color: 'var(--perigo)' }}
          >
            {erro}
          </p>
        )}
        {aviso && (
          <p
            className="mt-4 rounded p-3 text-sm"
            style={{ background: 'var(--sucesso-fundo)', color: 'var(--sucesso)' }}
          >
            {aviso}
          </p>
        )}

        {criando && (
          <FormularioDeCriacao
            papeis={papeis}
            onCancelar={() => setCriando(false)}
            onCriar={async (dados) => {
              await executar('nova', () => api.criarConta(dados), `Conta de ${dados.nome} criada.`);
              setCriando(false);
            }}
            ocupado={ocupado === 'nova'}
          />
        )}

        {carregando && (
          <p className="mt-6 text-sm" style={{ color: 'var(--texto-suave)' }}>
            Carregando…
          </p>
        )}

        <div className="mt-6 space-y-3">
          {contas.map((c) => (
            <LinhaDaConta
              key={c.id}
              conta={c}
              papeis={papeis}
              podeAlterar={souAdministrador}
              ocupado={ocupado === c.id}
              onAlterar={(dados, texto) => executar(c.id, () => api.alterarConta(c.id, dados), texto)}
              onSenha={(senha, motivo) =>
                executar(
                  c.id,
                  () => api.redefinirSenhaDaConta(c.id, senha, motivo),
                  `Senha de ${c.nome} redefinida. As sessões abertas dela foram encerradas.`,
                )
              }
              onResetarMfa={() =>
                executar(
                  c.id,
                  () => api.resetarMfaDaConta(c.id),
                  `${c.nome} vai cadastrar um segundo fator novo no próximo acesso.`,
                )
              }
              onRemover={() =>
                executar(c.id, () => api.removerConta(c.id), `Conta de ${c.nome} removida.`)
              }
            />
          ))}
        </div>

        <Papeis
          papeis={papeis}
          podeAlterar={souAdministrador}
          ocupado={ocupado}
          onCriar={(dados) =>
            executar('papel:novo', () => api.criarPapel(dados), `Papel "${dados.nome}" criado.`)
          }
          onEditar={(chave, dados) =>
            executar(
              `papel:${chave}`,
              () => api.editarPapel(chave, dados),
              `Papel "${dados.nome}" salvo. Quem usa este papel foi desconectado e entra de novo com o acesso novo.`,
            )
          }
          onExcluir={(p) =>
            executar(`papel:${p.chave}`, () => api.excluirPapel(p.chave), `Papel "${p.nome}" excluído.`)
          }
        />
      </main>
    </>
  );
}

function LinhaDaConta({
  conta,
  papeis,
  podeAlterar,
  ocupado,
  onAlterar,
  onSenha,
  onResetarMfa,
  onRemover,
}: {
  conta: AtendenteDoConsole;
  papeis: PapelDoConsole[];
  podeAlterar: boolean;
  ocupado: boolean;
  onAlterar: (
    dados: { nome?: string; papel?: string; status?: 'ativo' | 'suspenso' },
    texto: string,
  ) => void;
  onSenha: (senha: string, motivo: string) => void;
  onResetarMfa: () => void;
  onRemover: () => void;
}) {
  const [painel, setPainel] = useState<'senha' | 'remover' | null>(null);

  // Último administrador: a API recusa, e a tela avisa ANTES do clique. Sem isso, a
  // pessoa descobre a trava errando — e "só existe você" é exatamente o que ela
  // precisa saber para promover alguém primeiro.
  const administradores = papeis
    .filter((p) => podeAdministrarContas(p.permissoes))
    .reduce((soma, p) => soma + p.atendentes, 0);
  const ehUltimoAdministrador =
    conta.status === 'ativo' && podeAdministrarContas(conta.permissoes) && administradores <= 1;

  const travado = conta.souEu || ehUltimoAdministrador;
  const motivoDaTrava = conta.souEu
    ? 'Esta é a sua conta. Papel e acesso próprios não se alteram aqui.'
    : 'Única conta que administra o console. Promova outra pessoa antes de mexer nesta.';

  return (
    <article
      className="rounded-lg p-4"
      style={{
        background: 'var(--superficie)',
        border: '1px solid var(--borda)',
        opacity: conta.status === 'ativo' ? 1 : 0.72,
      }}
    >
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="min-w-[14rem] flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-bold">{conta.nome}</h2>
            {conta.souEu && (
              <span
                className="rounded px-2 py-0.5 text-[11px] font-bold"
                style={{ background: 'var(--superficie-2)', color: 'var(--texto-suave)' }}
              >
                você
              </span>
            )}
            {conta.status === 'suspenso' && (
              <span
                className="rounded px-2 py-0.5 text-[11px] font-bold"
                style={{ background: 'var(--perigo-fundo)', color: 'var(--perigo)' }}
              >
                suspenso
              </span>
            )}
          </div>
          <p className="text-sm" style={{ color: 'var(--texto-suave)' }}>
            {conta.email}
          </p>
        </div>

        <dl className="grid min-w-[16rem] flex-1 grid-cols-2 gap-x-4 text-sm">
          <div>
            <dt className="text-xs" style={{ color: 'var(--texto-suave)' }}>
              Segundo fator
            </dt>
            <dd>{conta.mfaCadastrado ? 'cadastrado' : 'não cadastrado'}</dd>
          </div>
          <div>
            <dt className="text-xs" style={{ color: 'var(--texto-suave)' }}>
              Último acesso
            </dt>
            <dd>
              {conta.ultimoAcesso
                ? new Date(conta.ultimoAcesso).toLocaleString('pt-BR')
                : 'nunca entrou'}
            </dd>
          </div>
        </dl>
      </div>

      {/*
        O papel e o que ele autoriza ficam lado a lado. Um seletor sozinho faria
        promover a administrador parecer trocar um rótulo.
      */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {podeAlterar && !travado ? (
          <select
            value={conta.papel}
            disabled={ocupado}
            onChange={(e) =>
              onAlterar(
                { papel: e.target.value },
                `${conta.nome} agora é ${papeis.find((p) => p.chave === e.target.value)?.nome ?? e.target.value}. As sessões abertas foram encerradas.`,
              )
            }
            className="alvo rounded border px-2 py-1 text-sm"
            style={{ borderColor: 'var(--borda)', background: 'var(--superficie)' }}
          >
            {papeis.map((p) => (
              <option key={p.chave} value={p.chave}>
                {p.nome}
              </option>
            ))}
          </select>
        ) : (
          <span className="text-sm font-semibold">{conta.papelNome}</span>
        )}

        {/*
          O departamento vem antes das permissões porque é a pergunta que a operação
          faz primeiro: "esta pessoa atende quem?". `staff.read` diz o que ela pode;
          "Suporte" diz de quem ela lê a conversa.
        */}
        <Departamentos canais={conta.canais} />

        <span className="flex flex-wrap gap-1">
          {conta.permissoes.map((p) => (
            <code
              key={p}
              className="rounded px-1.5 py-0.5 text-[11px]"
              style={{ background: 'var(--superficie-2)', color: 'var(--texto-suave)' }}
            >
              {p}
            </code>
          ))}
        </span>
      </div>

      {podeAlterar && travado && (
        <p className="mt-2 text-xs" style={{ color: 'var(--texto-suave)' }}>
          {motivoDaTrava}
        </p>
      )}

      {podeAlterar && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {!travado && (
            <Botao
              ocupado={ocupado}
              onClick={() =>
                onAlterar(
                  { status: conta.status === 'ativo' ? 'suspenso' : 'ativo' },
                  conta.status === 'ativo'
                    ? `${conta.nome} está suspenso e foi desconectado agora.`
                    : `${conta.nome} voltou a ter acesso.`,
                )
              }
            >
              {conta.status === 'ativo' ? 'Suspender acesso' : 'Reativar acesso'}
            </Botao>
          )}

          <Botao ocupado={ocupado} onClick={() => setPainel(painel === 'senha' ? null : 'senha')}>
            Redefinir senha
          </Botao>

          {conta.mfaCadastrado && (
            <Botao ocupado={ocupado} onClick={onResetarMfa}>
              Zerar segundo fator
            </Botao>
          )}

          {!travado && (
            <Botao
              ocupado={ocupado}
              perigo
              onClick={() => setPainel(painel === 'remover' ? null : 'remover')}
            >
              Excluir
            </Botao>
          )}
        </div>
      )}

      {painel === 'senha' && (
        <FormularioDeSenha
          conta={conta}
          ocupado={ocupado}
          onCancelar={() => setPainel(null)}
          onConfirmar={(senha, motivo) => {
            onSenha(senha, motivo);
            setPainel(null);
          }}
        />
      )}

      {painel === 'remover' && (
        <div
          className="mt-3 rounded p-3"
          style={{ background: 'var(--superficie-2)', border: '1px solid var(--borda)' }}
        >
          <p className="text-sm font-semibold">
            Excluir a conta de {conta.nome} encerra o acesso agora.
          </p>
          <p className="mt-0.5 text-xs" style={{ color: 'var(--texto-suave)' }}>
            O histórico fica: os chamados que ela atendeu e os eventos de auditoria
            continuam com o nome dela. O e-mail não pode ser reaproveitado depois.
          </p>
          <div className="mt-2 flex gap-2">
            <Botao ocupado={ocupado} perigo onClick={onRemover}>
              {ocupado ? 'Excluindo…' : 'Confirmar exclusão'}
            </Botao>
            <Botao ocupado={false} onClick={() => setPainel(null)}>
              Cancelar
            </Botao>
          </div>
        </div>
      )}
    </article>
  );
}

function FormularioDeCriacao({
  papeis,
  onCriar,
  onCancelar,
  ocupado,
}: {
  papeis: PapelDoConsole[];
  onCriar: (dados: { nome: string; email: string; papel: string; senha: string }) => void;
  onCancelar: () => void;
  ocupado: boolean;
}) {
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [papel, setPapel] = useState(papeis[0]?.chave ?? '');
  const [senha, setSenha] = useState('');

  const escolhido = useMemo(() => papeis.find((p) => p.chave === papel), [papeis, papel]);
  const completo = nome.trim().length >= 3 && email.trim().length >= 3 && senha.length >= 8;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (completo) onCriar({ nome: nome.trim(), email: email.trim(), papel, senha });
      }}
      className="mt-4 rounded-lg p-4"
      style={{ background: 'var(--superficie)', border: '1px solid var(--borda)' }}
    >
      <h2 className="font-bold">Nova conta do console</h2>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Campo rotulo="Nome de quem vai usar">
          <input
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            className="alvo w-full rounded border px-3 py-2 text-sm"
            style={{ borderColor: 'var(--borda)' }}
          />
        </Campo>

        {/*
          `type="text"`, e não `type="email"`: o login aceita identificador sem arroba
          (a conta curta da demonstração é `admin`), e o navegador recusaria antes de
          a requisição sair. Mesmo motivo da tela de entrada.
        */}
        <Campo rotulo="Usuário ou e-mail corporativo">
          <input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="off"
            className="alvo w-full rounded border px-3 py-2 text-sm"
            style={{ borderColor: 'var(--borda)' }}
          />
        </Campo>

        <Campo rotulo="Papel">
          <select
            value={papel}
            onChange={(e) => setPapel(e.target.value)}
            className="alvo w-full rounded border px-3 py-2 text-sm"
            style={{ borderColor: 'var(--borda)', background: 'var(--superficie)' }}
          >
            {papeis.map((p) => (
              <option key={p.chave} value={p.chave}>
                {p.nome}
              </option>
            ))}
          </select>
        </Campo>

        <Campo rotulo="Senha inicial (mínimo de 8 caracteres)">
          <input
            type="password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            autoComplete="new-password"
            className="alvo w-full rounded border px-3 py-2 text-sm"
            style={{ borderColor: 'var(--borda)' }}
          />
        </Campo>
      </div>

      {escolhido && (
        <div className="mt-3 space-y-1">
          <p className="text-xs" style={{ color: 'var(--texto-suave)' }}>
            Este papel autoriza: {escolhido.permissoes.join(', ')}
            {podeAdministrarContas(escolhido.permissoes) &&
              ' — inclusive criar e remover contas do console.'}
          </p>
          {/* Escolher o papel é escolher o departamento. Quem cria a conta precisa
              ver isso antes de salvar, e não descobrir quando a pessoa reclamar que
              a fila está vazia. */}
          <Departamentos canais={escolhido.canais} />
        </div>
      )}

      <div className="mt-4 flex gap-2">
        <button
          type="submit"
          disabled={!completo || ocupado}
          className="alvo rounded px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          style={{ background: 'var(--marca-vivid)' }}
        >
          {ocupado ? 'Criando…' : 'Criar conta'}
        </button>
        <button
          type="button"
          onClick={onCancelar}
          className="alvo rounded px-4 py-2 text-sm font-semibold"
          style={{ border: '1px solid var(--borda)' }}
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}

function FormularioDeSenha({
  conta,
  onConfirmar,
  onCancelar,
  ocupado,
}: {
  conta: AtendenteDoConsole;
  onConfirmar: (senha: string, motivo: string) => void;
  onCancelar: () => void;
  ocupado: boolean;
}) {
  const [senha, setSenha] = useState('');
  const [motivo, setMotivo] = useState('');
  const completo = senha.length >= 8 && motivo.trim().length >= 10;

  return (
    <div
      className="mt-3 rounded p-3"
      style={{ background: 'var(--superficie-2)', border: '1px solid var(--borda)' }}
    >
      <p className="text-sm font-semibold">Redefinir a senha de {conta.nome}</p>
      <p className="mt-0.5 text-xs" style={{ color: 'var(--texto-suave)' }}>
        {conta.souEu
          ? 'É a sua conta: você vai precisar entrar de novo com a senha nova.'
          : 'As sessões abertas desta conta são encerradas na hora.'}{' '}
        O motivo entra na cadeia de auditoria; a senha, não.
      </p>

      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <input
          type="password"
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          placeholder="Senha nova (mínimo de 8)"
          autoComplete="new-password"
          className="alvo rounded border px-3 py-2 text-sm"
          style={{ borderColor: 'var(--borda)' }}
        />
        <input
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          placeholder="Por que está trocando"
          className="alvo rounded border px-3 py-2 text-sm"
          style={{ borderColor: 'var(--borda)' }}
        />
      </div>

      <div className="mt-2 flex gap-2">
        <button
          onClick={() => onConfirmar(senha, motivo.trim())}
          disabled={!completo || ocupado}
          className="alvo rounded px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          style={{ background: 'var(--marca-vivid)' }}
        >
          {ocupado ? 'Salvando…' : 'Redefinir'}
        </button>
        <button
          onClick={onCancelar}
          className="alvo rounded px-4 py-2 text-sm font-semibold"
          style={{ border: '1px solid var(--borda)' }}
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}

/**
 * Os papéis: incluir, editar e excluir (24/09/2026).
 *
 * As permissões saem do `CATALOGO_DE_PERMISSOES`, em caixas de marcar — nunca campo
 * livre: a lista é acoplada ao código (`@ExigePermissao('doc.reveal')`), e uma string
 * digitada errada criaria papel que não autoriza nada, ou tudo.
 *
 * Excluir só aparece em papel sem conta; a API recusa de qualquer jeito, e diz
 * quantas contas ainda usam o papel.
 */
function Papeis({
  papeis,
  podeAlterar,
  ocupado,
  onCriar,
  onEditar,
  onExcluir,
}: {
  papeis: PapelDoConsole[];
  podeAlterar: boolean;
  ocupado: string | null;
  onCriar: (dados: CriarPapel) => Promise<boolean>;
  onEditar: (chave: string, dados: Omit<CriarPapel, 'chave'>) => Promise<boolean>;
  onExcluir: (p: PapelDoConsole) => Promise<boolean>;
}) {
  const [editando, setEditando] = useState<string | null>(null);
  const [excluindo, setExcluindo] = useState<string | null>(null);

  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold">Papéis de acesso</h2>
          <p className="mt-1 max-w-2xl text-sm" style={{ color: 'var(--texto-suave)' }}>
            Alterar um papel muda o acesso de todas as contas que o usam, na hora: elas são
            desconectadas e entram de novo com o acesso novo.
          </p>
        </div>
        {podeAlterar && editando !== 'novo' && (
          <button
            onClick={() => setEditando('novo')}
            className="alvo rounded px-4 py-2 text-sm font-semibold text-white"
            style={{ background: 'var(--marca-vivid)' }}
          >
            Novo papel
          </button>
        )}
      </div>

      {editando === 'novo' && (
        <FormularioDePapel
          ocupado={ocupado === 'papel:novo'}
          onCancelar={() => setEditando(null)}
          onSalvar={async (dados) => {
            if (await onCriar(dados)) setEditando(null);
          }}
        />
      )}

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {papeis.map((p) =>
          editando === p.chave ? (
            <div key={p.chave} className="sm:col-span-2">
              <FormularioDePapel
                papel={p}
                ocupado={ocupado === `papel:${p.chave}`}
                onCancelar={() => setEditando(null)}
                onSalvar={async ({ chave: _chave, ...dados }) => {
                  if (await onEditar(p.chave, dados)) setEditando(null);
                }}
              />
            </div>
          ) : (
            <div
              key={p.chave}
              className="rounded-lg p-3"
              style={{ background: 'var(--superficie)', border: '1px solid var(--borda)' }}
            >
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold">{p.nome}</h3>
                <code className="text-[11px]" style={{ color: 'var(--texto-suave)' }}>
                  {p.chave}
                </code>
                <span className="text-xs" style={{ color: 'var(--texto-suave)' }}>
                  {p.atendentes === 1 ? '1 conta ativa' : `${p.atendentes} contas ativas`}
                </span>
              </div>
              <div className="mt-1">
                <Departamentos canais={p.canais} />
              </div>
              <div className="mt-1 flex flex-wrap gap-1">
                {p.permissoes.map((perm) => (
                  <code
                    key={perm}
                    className="rounded px-1.5 py-0.5 text-[11px]"
                    style={{ background: 'var(--superficie-2)', color: 'var(--texto-suave)' }}
                  >
                    {perm}
                  </code>
                ))}
              </div>

              {podeAlterar && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Botao ocupado={ocupado !== null} onClick={() => setEditando(p.chave)}>
                    Editar
                  </Botao>
                  <Botao
                    ocupado={ocupado !== null}
                    perigo
                    onClick={() => setExcluindo(excluindo === p.chave ? null : p.chave)}
                  >
                    Excluir
                  </Botao>
                </div>
              )}

              {excluindo === p.chave && (
                <div
                  className="mt-3 rounded p-3"
                  style={{ background: 'var(--superficie-2)', border: '1px solid var(--borda)' }}
                >
                  {p.atendentes > 0 ? (
                    <p className="text-sm">
                      Este papel ainda tem {p.atendentes === 1 ? '1 conta' : `${p.atendentes} contas`}.
                      Mova essas pessoas para outro papel antes de excluir.
                    </p>
                  ) : (
                    <>
                      <p className="text-sm font-semibold">Excluir o papel &quot;{p.nome}&quot;?</p>
                      <p className="mt-0.5 text-xs" style={{ color: 'var(--texto-suave)' }}>
                        Ele some desta tela e não pode mais ser atribuído. A chave{' '}
                        <code>{p.chave}</code> fica reservada, porque a auditoria cita o papel
                        por ela.
                      </p>
                    </>
                  )}
                  <div className="mt-2 flex gap-2">
                    {p.atendentes === 0 && (
                      <Botao
                        ocupado={ocupado === `papel:${p.chave}`}
                        perigo
                        onClick={() => void onExcluir(p).then((ok) => ok && setExcluindo(null))}
                      >
                        Confirmar exclusão
                      </Botao>
                    )}
                    <Botao ocupado={false} onClick={() => setExcluindo(null)}>
                      Cancelar
                    </Botao>
                  </div>
                </div>
              )}
            </div>
          ),
        )}
      </div>
    </section>
  );
}

/** Permissões do catálogo agrupadas por área, na ordem em que o catálogo as lista. */
const AREAS = CATALOGO_DE_PERMISSOES.reduce<Record<string, typeof CATALOGO_DE_PERMISSOES[number][]>>(
  (grupos, p) => ({ ...grupos, [p.area]: [...(grupos[p.area] ?? []), p] }),
  {},
);

function FormularioDePapel({
  papel,
  ocupado,
  onSalvar,
  onCancelar,
}: {
  papel?: PapelDoConsole;
  ocupado: boolean;
  onSalvar: (dados: CriarPapel) => Promise<void>;
  onCancelar: () => void;
}) {
  const [chave, setChave] = useState(papel?.chave ?? '');
  const [nome, setNome] = useState(papel?.nome ?? '');
  const [tudo, setTudo] = useState(papel?.permissoes.includes('*') ?? false);
  // Coringa de área (`ticket.*`) aparece como todas as caixas daquela área marcadas,
  // e é salvo por extenso.
  const [marcadas, setMarcadas] = useState<Set<string>>(
    () =>
      new Set(
        CATALOGO_DE_PERMISSOES.filter((c) => papel && permite(papel.permissoes, c.chave)).map(
          (c) => c.chave,
        ),
      ),
  );
  const [canais, setCanais] = useState<Set<string>>(() => new Set(papel?.canais ?? ['*']));

  const permissoes = tudo ? ['*'] : [...marcadas];
  const completo =
    /^[a-z][a-z0-9_-]{1,39}$/.test(chave) && nome.trim().length >= 3 && permissoes.length > 0;

  function alternar<T>(conjunto: Set<T>, valor: T, set: (s: Set<T>) => void) {
    const novo = new Set(conjunto);
    if (novo.has(valor)) novo.delete(valor);
    else novo.add(valor);
    set(novo);
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (completo) void onSalvar({ chave, nome: nome.trim(), permissoes, canais: [...canais] });
      }}
      className="mt-4 rounded-lg p-4"
      style={{ background: 'var(--superficie)', border: '1px solid var(--borda)' }}
    >
      <h3 className="font-bold">{papel ? `Editar "${papel.nome}"` : 'Novo papel de acesso'}</h3>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Campo rotulo="Nome">
          <input
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Atendente de cobrança"
            className="alvo w-full rounded border px-3 py-2 text-sm"
            style={{ borderColor: 'var(--borda)' }}
          />
        </Campo>
        <Campo rotulo={papel ? 'Chave (não muda)' : 'Chave (minúsculas, sem espaço)'}>
          <input
            value={chave}
            disabled={!!papel}
            onChange={(e) => setChave(e.target.value.toLowerCase())}
            placeholder="cobranca"
            className="alvo w-full rounded border px-3 py-2 text-sm disabled:opacity-60"
            style={{ borderColor: 'var(--borda)' }}
          />
        </Campo>
      </div>

      <fieldset className="mt-4">
        <legend className="text-sm font-semibold">O que pode fazer</legend>
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={tudo} onChange={(e) => setTudo(e.target.checked)} />
          <span>
            <strong>Tudo</strong> — administrador, inclusive o que for criado depois
          </span>
        </label>
        {!tudo && (
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {Object.entries(AREAS).map(([area, itens]) => (
              <div key={area}>
                <p className="text-xs font-semibold" style={{ color: 'var(--texto-suave)' }}>
                  {area}
                </p>
                {itens.map((p) => (
                  <label key={p.chave} className="mt-1 flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={marcadas.has(p.chave)}
                      onChange={() => alternar(marcadas, p.chave, setMarcadas)}
                    />
                    <span>
                      {p.rotulo}{' '}
                      <code className="text-[11px]" style={{ color: 'var(--texto-suave)' }}>
                        {p.chave}
                      </code>
                    </span>
                  </label>
                ))}
              </div>
            ))}
          </div>
        )}
      </fieldset>

      <fieldset className="mt-4">
        <legend className="text-sm font-semibold">De quem vê a fila</legend>
        <div className="mt-2 flex flex-wrap gap-3">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={canais.has('*')}
              onChange={(e) => setCanais(new Set(e.target.checked ? ['*'] : []))}
            />
            Todos os departamentos
          </label>
          {!canais.has('*') &&
            canalAtendimento.options.map((c) => (
              <label key={c} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={canais.has(c)}
                  onChange={() => alternar(canais, c, setCanais)}
                />
                {ROTULO_CANAL[c] ?? c}
              </label>
            ))}
        </div>
        {canais.size === 0 && (
          <p className="mt-1 text-xs font-semibold" style={{ color: 'var(--perigo)' }}>
            Sem departamento, quem tiver este papel não vê fila nenhuma.
          </p>
        )}
      </fieldset>

      <div className="mt-4 flex gap-2">
        <button
          type="submit"
          disabled={!completo || ocupado}
          className="alvo rounded px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          style={{ background: 'var(--marca-vivid)' }}
        >
          {ocupado ? 'Salvando…' : papel ? 'Salvar papel' : 'Criar papel'}
        </button>
        <button
          type="button"
          onClick={onCancelar}
          className="alvo rounded px-4 py-2 text-sm font-semibold"
          style={{ border: '1px solid var(--borda)' }}
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}

/**
 * Os departamentos do papel, em português.
 *
 * `['*']` vira "Todos os departamentos" e lista vazia vira um aviso, porque as duas
 * situações são invisíveis de outro jeito: quem tem `{}` entra no console, encontra a
 * fila vazia e conclui que não há chamado — quando o que não há é acesso.
 */
function Departamentos({ canais }: { canais: string[] }) {
  if (canais.includes('*')) {
    return (
      <span className="text-xs font-semibold" style={{ color: 'var(--texto-suave)' }}>
        Atende todos os departamentos
      </span>
    );
  }

  if (canais.length === 0) {
    return (
      <span className="text-xs font-semibold" style={{ color: 'var(--perigo)' }}>
        Sem departamento — não vê fila nenhuma
      </span>
    );
  }

  return (
    <span className="flex flex-wrap items-center gap-1">
      <span className="text-xs" style={{ color: 'var(--texto-suave)' }}>
        Atende
      </span>
      {canais.map((c) => (
        <span
          key={c}
          className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
          style={{ background: 'var(--superficie-2)' }}
        >
          {ROTULO_CANAL[c] ?? c}
        </span>
      ))}
    </span>
  );
}

function Campo({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-semibold">{rotulo}</span>
      {children}
    </label>
  );
}

function Botao({
  children,
  onClick,
  ocupado,
  perigo,
}: {
  children: React.ReactNode;
  onClick: () => void;
  ocupado: boolean;
  perigo?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={ocupado}
      className="alvo rounded px-3 py-1.5 text-sm font-semibold disabled:opacity-50"
      style={{
        border: '1px solid var(--borda)',
        color: perigo ? 'var(--perigo)' : 'inherit',
      }}
    >
      {children}
    </button>
  );
}
