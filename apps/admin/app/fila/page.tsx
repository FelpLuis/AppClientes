'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ItemDaFila } from '@updown/contracts';
import { canaisDoPapel } from '@updown/contracts';
import { Cabecalho } from '../../componentes/cabecalho';
import { IndicadorAoVivo } from '../../componentes/ao-vivo';
import { PastilhaDePrioridade, SeloDeSla, SeloEmpresarial } from '../../componentes/selos';
import { useEventosAoVivo } from '../../lib/ao-vivo';
import { api, ErroDaApi, sessaoGuardada } from '../../lib/api';
import { esperandoHa, ROTULO_CANAL } from '../../lib/formato';

/**
 * Bipe curto quando entra chamado. Gerado na hora (Web Audio), sem arquivo de som no
 * repositório. O navegador só toca depois de a pessoa ter interagido com a página —
 * se não puder, fica em silêncio, e o título da aba continua avisando.
 */
function avisarChamadoNovo(): void {
  try {
    const Contexto =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Contexto) return;
    const ctx = new Contexto();
    const osc = ctx.createOscillator();
    const volume = ctx.createGain();
    osc.frequency.value = 880;
    volume.gain.setValueAtTime(0.08, ctx.currentTime);
    volume.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
    osc.connect(volume).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
    osc.onended = () => void ctx.close();
  } catch {
    // Som é cortesia; falhar aqui não pode quebrar a fila.
  }
}

const CANAIS = ['suporte', 'financeiro', 'vendas', 'sac', 'indicacoes', 'cancelamento'];

/**
 * A fila do atendente.
 *
 * Ordenada por prioridade e depois por abertura — exatamente o índice parcial
 * `tickets_fila` criado na sessão 1. CNPJ aparece no topo com o selo visível: a
 * promessa que o app faz ao cliente precisa ser verdadeira aqui.
 */
export default function Fila() {
  const [itens, setItens] = useState<ItemDaFila[]>([]);
  const [canal, setCanal] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);

  /**
   * Os departamentos do papel (§6.2). O filtro só oferece o que a API aceitaria —
   * um botão "Financeiro" para quem atende suporte só existiria para responder 403.
   *
   * A barreira continua sendo a API: esconder botão não protege nada, porque a rota
   * responde a `curl` do mesmo jeito. Isto é sobre a tela não mentir sobre o acesso.
   */
  // Lido depois de montar: a sessão mora no `sessionStorage`, que o servidor não tem.
  // Ler durante o render fazia o HTML do servidor ("sem departamento") divergir do
  // cliente, e o React refazia a árvore inteira com erro de hidratação no console.
  const [canaisDaSessao, setCanaisDaSessao] = useState<string[] | null>(null);
  useEffect(() => setCanaisDaSessao(sessaoGuardada()?.atendente.canais ?? []), []);
  const meusCanais = canaisDoPapel(canaisDaSessao ?? [], CANAIS);
  const atendeTudo = meusCanais.length === CANAIS.length;

  const carregar = useCallback(async () => {
    try {
      setItens(await api.fila(canal ?? undefined));
      setErro(null);
    } catch (e) {
      setErro(e instanceof ErroDaApi ? e.message : 'Não deu para carregar a fila.');
    } finally {
      setCarregando(false);
    }
  }, [canal]);

  // Rajada de eventos (cliente mandando cinco fotos seguidas) vira uma leitura só.
  const recarga = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const recarregarEmBreve = useCallback(() => {
    if (recarga.current) clearTimeout(recarga.current);
    recarga.current = setTimeout(() => void carregar(), 400);
  }, [carregar]);

  const [novos, setNovos] = useState(0);
  const aoVivo = useEventosAoVivo((evento) => {
    if (evento.tipo === 'chamado.atualizado' && evento.status === 'aberto') {
      setNovos((n) => n + 1);
      avisarChamadoNovo();
    }
    // Mensagem nova mexe no contador de não lidas; chamado atualizado mexe na lista.
    // Digitando e presença não mudam nada que a fila mostre.
    if (evento.tipo === 'mensagem.nova' || evento.tipo === 'chamado.atualizado') {
      recarregarEmBreve();
    }
  });

  useEffect(() => {
    void carregar();
    // Rede de segurança: o socket entrega na hora; a consulta só cobre o intervalo em
    // que ele estiver fora (rede caiu, ws-gw reiniciando). Sem socket, volta aos 10 s.
    const t = setInterval(() => void carregar(), aoVivo === 'ao_vivo' ? 60_000 : 10_000);
    return () => clearInterval(t);
  }, [carregar, aoVivo]);

  // O contador de "novos" é do título da aba: quem atende deixa o console atrás de
  // outra janela, e é pelo título que percebe que chegou alguém.
  useEffect(() => {
    const zerar = () => {
      if (document.visibilityState === 'visible') setNovos(0);
    };
    document.addEventListener('visibilitychange', zerar);
    return () => document.removeEventListener('visibilitychange', zerar);
  }, []);
  useEffect(() => {
    const base = 'Fila de atendimento · UpDown';
    document.title = novos > 0 && document.visibilityState !== 'visible' ? `(${novos}) ${base}` : base;
  }, [novos, itens]);

  const empresariais = itens.filter((i) => i.cliente.ehEmpresa).length;
  const estourados = itens.filter((i) => i.slaEstourado).length;

  return (
    <>
      <Cabecalho />
      <main id="conteudo" className="mx-auto max-w-6xl p-6">
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">Fila de atendimento</h1>
          <span className="text-sm" style={{ color: 'var(--texto-suave)' }}>
            {itens.length} em aberto · {empresariais} empresarial
            {estourados > 0 ? ` · ${estourados} com SLA estourado` : ''}
          </span>
          <IndicadorAoVivo situacao={aoVivo} />
          {canaisDaSessao !== null && !atendeTudo && (
            <span
              className="rounded-full px-2.5 py-1 text-xs font-semibold"
              style={{ background: 'var(--superficie-2)', color: 'var(--texto-suave)' }}
            >
              {meusCanais.length === 0
                ? 'Seu perfil ainda não tem departamento'
                : `Seu departamento: ${meusCanais.map((c) => ROTULO_CANAL[c] ?? c).join(', ')}`}
            </span>
          )}
        </div>

        <div className="mb-4 flex flex-wrap gap-2">
          <Filtro
            ativo={canal === null}
            onClick={() => setCanal(null)}
            rotulo={atendeTudo ? 'Todos' : 'Meus departamentos'}
          />
          {meusCanais.map((c) => (
            <Filtro
              key={c}
              ativo={canal === c}
              onClick={() => setCanal(c)}
              rotulo={ROTULO_CANAL[c] ?? c}
            />
          ))}
        </div>

        {erro ? (
          <p
            className="mb-4 rounded-lg p-3 text-sm"
            style={{ background: 'var(--perigo-fundo)', color: 'var(--perigo)' }}
          >
            {erro}
          </p>
        ) : null}

        {carregando ? (
          <p style={{ color: 'var(--texto-suave)' }}>Carregando…</p>
        ) : itens.length === 0 ? (
          <div
            className="rounded-xl border p-10 text-center"
            style={{ background: 'var(--superficie)', borderColor: 'var(--borda)' }}
          >
            <p className="font-semibold">
              {meusCanais.length === 0
                ? 'Seu perfil não atende nenhum departamento'
                : 'Nenhum chamado em aberto'}
            </p>
            <p className="mt-1 text-sm" style={{ color: 'var(--texto-suave)' }}>
              {meusCanais.length === 0
                ? 'Fila vazia aqui não quer dizer fila vazia na operação. Fale com quem administra o console para receber um departamento.'
                : 'Quando um cliente abrir uma conversa, ela aparece aqui.'}
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {itens.map((i) => (
              <ItemDaLista key={i.id} item={i} />
            ))}
          </ul>
        )}
      </main>
    </>
  );
}

function ItemDaLista({ item }: { item: ItemDaFila }) {
  const destacado = item.prioridade === 1;

  return (
    <li>
      <Link
        href={`/cliente/${item.cliente.id}?chamado=${item.id}`}
        className="flex items-center gap-4 rounded-xl border p-4 transition hover:shadow-sm"
        style={{
          background: 'var(--superficie)',
          borderColor: destacado ? 'var(--marca-roxo)' : 'var(--borda)',
          borderWidth: destacado ? 2 : 1,
        }}
      >
        <PastilhaDePrioridade prioridade={item.prioridade} />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate font-semibold">{item.cliente.nome}</span>
            {item.cliente.ehEmpresa ? <SeloEmpresarial /> : null}
            {item.cliente.inadimplente ? (
              <span
                className="rounded px-1.5 py-0.5 text-[11px] font-semibold"
                style={{ background: 'var(--atencao-fundo)', color: 'var(--atencao)' }}
              >
                em atraso
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 truncate text-sm" style={{ color: 'var(--texto-suave)' }}>
            {item.assunto ?? ROTULO_CANAL[item.canal] ?? item.canal}
            {' · '}
            <span className="font-mono text-xs">{item.protocolo}</span>
            {' · '}
            {/* Documento mascarado por padrão (§6.3). Revelar exige justificativa. */}
            {item.cliente.documentoMascarado}
          </p>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1 text-xs">
          <SeloDeSla estourado={item.slaEstourado} venceEm={item.slaVenceEm} />
          <span style={{ color: 'var(--texto-suave)' }}>
            {esperandoHa(item.esperandoHaSegundos)}
          </span>
          {item.naoLidas > 0 ? (
            <span
              className="rounded-full px-2 py-0.5 font-bold text-white"
              style={{ background: 'var(--marca-vivid)' }}
            >
              {item.naoLidas}
            </span>
          ) : null}
        </div>
      </Link>
    </li>
  );
}

function Filtro({
  ativo,
  onClick,
  rotulo,
}: {
  ativo: boolean;
  onClick: () => void;
  rotulo: string;
}) {
  return (
    <button
      onClick={onClick}
      className="rounded-full border px-3 py-1.5 text-sm"
      style={{
        background: ativo ? 'var(--marca-vivid)' : 'var(--superficie)',
        color: ativo ? '#fff' : 'var(--texto)',
        borderColor: ativo ? 'var(--marca-vivid)' : 'var(--borda)',
      }}
    >
      {rotulo}
    </button>
  );
}
