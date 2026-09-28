'use client';

import { useCallback, useEffect, useState } from 'react';
import type { SorteioNoConsole } from '@updown/contracts';
import { permite } from '@updown/contracts';
import { Cabecalho } from '../../componentes/cabecalho';
import { SeloDemo } from '../../componentes/selos';
import { api, ErroDaApi, sessaoGuardada } from '../../lib/api';
import { Botao, Campo, ENTRADA, paraIso } from '../../componentes/painel';

/**
 * Operação do sorteio (§9).
 *
 * Os quatro passos aparecem como quatro botões, um de cada vez, na ordem — e não como
 * um "rodar sorteio" que faz tudo. A ordem **é** o mecanismo: comprometer antes de
 * fechar impede escolher a semente depois de ver quem entrou; fechar antes de apurar
 * impede acrescentar participante depois de ver o número. Um botão só esconderia
 * justamente o que dá valor à coisa toda.
 *
 * Cada passo é irreversível, então cada um pede confirmação escrita na tela — e o
 * texto diz o que não vai poder ser desfeito, em vez de um "tem certeza?".
 */
export default function Sorteios() {
  const [sorteios, setSorteios] = useState<SorteioNoConsole[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      setSorteios(await api.sorteios());
      setErro(null);
    } catch (e) {
      setErro(e instanceof ErroDaApi ? e.message : 'Não deu para carregar os sorteios.');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const podeExcluir = permite(sessaoGuardada()?.atendente.permissoes ?? [], 'raffle.write');

  async function excluir(id: string) {
    setOcupado(id);
    setErro(null);
    try {
      await api.excluirSorteio(id);
      setSorteios((antes) => antes.filter((s) => s.id !== id));
    } catch (e) {
      setErro(e instanceof ErroDaApi ? e.message : 'Não deu certo. Tente de novo.');
    } finally {
      setOcupado(null);
    }
  }

  async function executar(id: string, acao: () => Promise<SorteioNoConsole>) {
    setOcupado(id);
    setErro(null);
    try {
      const atualizado = await acao();
      setSorteios((antes) => antes.map((s) => (s.id === id ? atualizado : s)));
    } catch (e) {
      setErro(e instanceof ErroDaApi ? e.message : 'Não deu certo. Tente de novo.');
    } finally {
      setOcupado(null);
    }
  }

  return (
    <>
      <Cabecalho />
      <main id="conteudo" className="mx-auto max-w-5xl p-6">
        <h1 className="text-2xl font-bold">Sorteios</h1>
        <p className="mt-1 text-sm" style={{ color: 'var(--texto-suave)' }}>
          Quatro passos, nesta ordem, cada um irreversível: comprometer a semente, fechar a
          lista, apurar com a entropia pública e revelar a semente.
        </p>

        {erro && (
          <p
            className="mt-4 rounded p-3 text-sm"
            style={{ background: 'var(--perigo-fundo)', color: 'var(--perigo)' }}
          >
            {erro}
          </p>
        )}

        <NovoSorteio
          aoCriar={(s) => setSorteios((antes) => [s, ...antes])}
          aoErrar={setErro}
        />

        {carregando && (
          <p className="mt-6 text-sm" style={{ color: 'var(--texto-suave)' }}>
            Carregando…
          </p>
        )}

        <div className="mt-6 space-y-4">
          {sorteios.map((s) => (
            <Cartao
              key={s.id}
              sorteio={s}
              ocupado={ocupado === s.id}
              onComprometer={() => executar(s.id, () => api.comprometerSorteio(s.id))}
              onFechar={() => executar(s.id, () => api.fecharSorteio(s.id))}
              onApurar={(entropia) => executar(s.id, () => api.apurarSorteio(s.id, entropia))}
              onRevelar={() => executar(s.id, () => api.revelarSorteio(s.id))}
              onExcluir={podeExcluir ? () => excluir(s.id) : undefined}
            />
          ))}
        </div>
      </main>
    </>
  );
}

function Cartao({
  sorteio,
  ocupado,
  onComprometer,
  onFechar,
  onApurar,
  onRevelar,
  onExcluir,
}: {
  sorteio: SorteioNoConsole;
  ocupado: boolean;
  onComprometer: () => void;
  onFechar: () => void;
  onApurar: (entropia: string) => void;
  onRevelar: () => void;
  onExcluir?: () => void;
}) {
  // Valor fixo na demonstração; em produção, o resultado da Loteria Federal da data.
  // Fica editável para o operador colar o número de verdade quando houver.
  const [entropia, setEntropia] = useState('84213');

  const urlPublica =
    typeof window === 'undefined' ? '' : `${window.location.origin}/sorteio/${sorteio.id}/verificar`;

  return (
    <article
      className="rounded-lg p-5"
      style={{ background: 'var(--superficie)', border: '1px solid var(--borda)' }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-bold">{sorteio.titulo}</h2>
        {sorteio.simulado && <SeloDemo />}
        <span
          className="rounded px-2 py-0.5 text-[11px] font-bold"
          style={{ background: 'var(--superficie-2)', color: 'var(--texto-suave)' }}
        >
          {sorteio.status}
        </span>
      </div>
      <p className="mt-1 text-sm">{sorteio.premio}</p>

      {/*
        O aviso jurídico fica junto do botão que executa, não escondido num rodapé.
        Quem vai clicar precisa ler ali, no momento de clicar.
      */}
      {!sorteio.numeroDaAutorizacao && (
        <p
          className="mt-3 rounded p-3 text-sm"
          style={{ background: 'var(--atencao-fundo)', color: 'var(--atencao)' }}
        >
          <strong>Sem autorização legal cadastrada.</strong> Este sorteio roda como simulação e
          a página pública diz isso. Para valer de verdade é preciso a autorização prévia da
          Secretaria de Prêmios e Apostas (§9.3) — e a API recusa apurar sem ela.
        </p>
      )}

      <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        <Linha rotulo="Sorteio em" valor={new Date(sorteio.sorteioEm).toLocaleString('pt-BR')} />
        <Linha rotulo="Participantes" valor={String(sorteio.participantes)} />
        <Linha rotulo="Commit" valor={sorteio.commitHash ?? 'ainda não publicado'} mono />
        <Linha rotulo="Lista (sha256)" valor={sorteio.snapshotSha256 ?? 'ainda não fechada'} mono />
        <Linha
          rotulo="Bilhete vencedor"
          valor={sorteio.bilheteVencedor ? `#${sorteio.bilheteVencedor}` : 'ainda não apurado'}
        />
        <Linha rotulo="Semente" valor={sorteio.seedRevelado ?? 'ainda não revelada'} mono />
      </dl>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        {sorteio.proximoPasso === 'comprometer' && (
          <Acao
            ocupado={ocupado}
            rotulo="1 · Comprometer a semente"
            explicacao="Gera a semente, publica o sha256 dela e não permite trocar depois."
            onClick={onComprometer}
          />
        )}

        {sorteio.proximoPasso === 'fechar' && (
          <Acao
            ocupado={ocupado}
            rotulo="2 · Fechar a lista"
            explicacao="Congela quem está concorrendo, numera os bilhetes e publica o CSV com o hash."
            onClick={onFechar}
          />
        )}

        {sorteio.proximoPasso === 'apurar' && (
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm">
              <span className="block font-semibold">Entropia pública</span>
              <span className="block text-xs" style={{ color: 'var(--texto-suave)' }}>
                Em produção: resultado da Loteria Federal da data.
              </span>
              <input
                value={entropia}
                onChange={(e) => setEntropia(e.target.value)}
                className="mt-1 rounded border px-3 py-2 font-mono text-sm alvo"
                style={{ borderColor: 'var(--borda)' }}
              />
            </label>
            <Acao
              ocupado={ocupado}
              rotulo="3 · Apurar"
              explicacao="Calcula o vencedor. Não pode ser refeito."
              onClick={() => onApurar(entropia)}
            />
          </div>
        )}

        {sorteio.proximoPasso === 'revelar' && (
          <Acao
            ocupado={ocupado}
            rotulo="4 · Revelar a semente"
            explicacao="Publica a semente. A partir daqui qualquer pessoa refaz a conta."
            onClick={onRevelar}
          />
        )}

        {sorteio.proximoPasso === 'concluido' && (
          <span className="text-sm font-semibold" style={{ color: 'var(--sucesso)' }}>
            Concluído — a prova está pública.
          </span>
        )}

        {sorteio.commitHash && (
          <a
            href={urlPublica}
            target="_blank"
            rel="noreferrer"
            className="text-sm font-semibold underline"
            style={{ color: 'var(--marca-vivid)' }}
          >
            Abrir a página pública de verificação
          </a>
        )}
      </div>

      {onExcluir && (
        <div className="mt-4">
          <Acao
            ocupado={ocupado}
            rotulo="Excluir sorteio"
            explicacao={
              sorteio.commitHash
                ? 'Tira o sorteio do app e deste console. A página pública de verificação continua no ar: quem já tem o link segue conseguindo conferir.'
                : 'Tira o sorteio do app e deste console.'
            }
            onClick={onExcluir}
          />
        </div>
      )}
    </article>
  );
}

function Linha({ rotulo, valor, mono }: { rotulo: string; valor: string; mono?: boolean }) {
  return (
    <div className="flex gap-2">
      <dt className="shrink-0 font-semibold" style={{ color: 'var(--texto-suave)' }}>
        {rotulo}:
      </dt>
      <dd className={`min-w-0 break-all ${mono ? 'font-mono text-xs' : ''}`}>{valor}</dd>
    </div>
  );
}

function Acao({
  rotulo,
  explicacao,
  onClick,
  ocupado,
}: {
  rotulo: string;
  explicacao: string;
  onClick: () => void;
  ocupado: boolean;
}) {
  const [confirmando, setConfirmando] = useState(false);

  if (!confirmando) {
    return (
      <button
        onClick={() => setConfirmando(true)}
        disabled={ocupado}
        className="alvo rounded px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        style={{ background: 'var(--marca-vivid)' }}
      >
        {rotulo}
      </button>
    );
  }

  return (
    <div
      className="rounded p-3"
      style={{ background: 'var(--superficie-2)', border: '1px solid var(--borda)' }}
    >
      {/* O texto diz o que não dá para desfazer. "Tem certeza?" não informa nada. */}
      <p className="text-sm font-semibold">{explicacao}</p>
      <p className="mt-0.5 text-xs" style={{ color: 'var(--texto-suave)' }}>
        Esta ação não pode ser desfeita.
      </p>
      <div className="mt-2 flex gap-2">
        <button
          onClick={onClick}
          disabled={ocupado}
          className="alvo rounded px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          style={{ background: 'var(--marca-vivid)' }}
        >
          {ocupado ? 'Executando…' : 'Confirmar'}
        </button>
        <button
          onClick={() => setConfirmando(false)}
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
 * Criar sorteio. Nasce rascunho; o passo 1 (comprometer) já existe logo abaixo. Depois
 * do commit, regra, prêmio e data não mudam mais — a API recusa.
 */
function NovoSorteio({
  aoCriar,
  aoErrar,
}: {
  aoCriar: (s: SorteioNoConsole) => void;
  aoErrar: (m: string | null) => void;
}) {
  const vazio = { titulo: '', premio: '', regrasMd: '', sorteioEm: '', abreEm: '', autorizacao: '', valendo: false };
  const [aberto, setAberto] = useState(false);
  const [f, setF] = useState(vazio);
  const [enviando, setEnviando] = useState(false);

  async function criar() {
    setEnviando(true);
    aoErrar(null);
    try {
      const s = await api.criarSorteio({
        titulo: f.titulo,
        premio: f.premio,
        regrasMd: f.regrasMd,
        sorteioEm: paraIso(f.sorteioEm),
        abreEm: f.abreEm ? paraIso(f.abreEm) : null,
        numeroDaAutorizacao: f.autorizacao || null,
        valendo: f.valendo,
      });
      aoCriar(s);
      setF(vazio);
      setAberto(false);
    } catch (e) {
      aoErrar(e instanceof ErroDaApi ? e.message : 'Não deu para criar o sorteio.');
    } finally {
      setEnviando(false);
    }
  }

  if (!aberto) {
    return (
      <div className="mt-4">
        <Botao onClick={() => setAberto(true)}>Novo sorteio</Botao>
      </div>
    );
  }

  const pronto = f.titulo.trim().length >= 3 && f.premio.trim().length >= 3 && f.regrasMd.trim().length >= 20 && f.sorteioEm;

  return (
    <div className="mt-4 rounded-lg border p-4" style={{ background: 'var(--superficie)', borderColor: 'var(--marca-vivid)' }}>
      <h2 className="font-bold">Novo sorteio</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Campo rotulo="Título">
          <input className={ENTRADA} maxLength={120} value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} />
        </Campo>
        <Campo rotulo="Prêmio" dica='Ex.: "Smart TV 50 polegadas"'>
          <input className={ENTRADA} maxLength={200} value={f.premio} onChange={(e) => setF({ ...f, premio: e.target.value })} />
        </Campo>
        <Campo rotulo="Data do sorteio">
          <input type="datetime-local" className={ENTRADA} value={f.sorteioEm} onChange={(e) => setF({ ...f, sorteioEm: e.target.value })} />
        </Campo>
        <Campo rotulo="Aparece no app a partir de" dica="Em branco = aparece já.">
          <input type="datetime-local" className={ENTRADA} value={f.abreEm} onChange={(e) => setF({ ...f, abreEm: e.target.value })} />
        </Campo>
        <Campo rotulo="Nº da autorização legal" dica="Obrigatório para apurar um sorteio valendo.">
          <input className={ENTRADA} maxLength={60} value={f.autorizacao} onChange={(e) => setF({ ...f, autorizacao: e.target.value })} />
        </Campo>
        <label className="mt-6 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={f.valendo} onChange={(e) => setF({ ...f, valendo: e.target.checked })} />
          Sorteio valendo (sem marcar, roda como demonstração, com selo DEMO)
        </label>
      </div>
      <div className="mt-3">
        <Campo rotulo="Regras" dica="Quem participa, como se escolhe o ganhador, prazo para retirar o prêmio.">
          <textarea className={ENTRADA} rows={5} value={f.regrasMd} onChange={(e) => setF({ ...f, regrasMd: e.target.value })} />
        </Campo>
      </div>
      <div className="mt-3 flex gap-2">
        <Botao onClick={criar} desligado={!pronto || enviando}>Criar sorteio</Botao>
        <Botao tipo="secundario" onClick={() => setAberto(false)}>Cancelar</Botao>
      </div>
    </div>
  );
}
