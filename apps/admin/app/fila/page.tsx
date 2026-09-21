'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { ItemDaFila } from '@updown/contracts';
import { Cabecalho } from '../../componentes/cabecalho';
import { PastilhaDePrioridade, SeloDeSla, SeloEmpresarial } from '../../componentes/selos';
import { api, ErroDaApi } from '../../lib/api';
import { esperandoHa, ROTULO_CANAL } from '../../lib/formato';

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

  useEffect(() => {
    void carregar();
    // Enquanto o console não assina o WebSocket, a fila se atualiza a cada 10 s.
    const t = setInterval(() => void carregar(), 10_000);
    return () => clearInterval(t);
  }, [carregar]);

  const empresariais = itens.filter((i) => i.cliente.ehEmpresa).length;
  const estourados = itens.filter((i) => i.slaEstourado).length;

  return (
    <>
      <Cabecalho />
      <main className="mx-auto max-w-6xl p-6">
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">Fila de atendimento</h1>
          <span className="text-sm" style={{ color: 'var(--texto-suave)' }}>
            {itens.length} em aberto · {empresariais} empresarial
            {estourados > 0 ? ` · ${estourados} com SLA estourado` : ''}
          </span>
        </div>

        <div className="mb-4 flex flex-wrap gap-2">
          <Filtro ativo={canal === null} onClick={() => setCanal(null)} rotulo="Todos" />
          {CANAIS.map((c) => (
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
            <p className="font-semibold">Nenhum chamado em aberto</p>
            <p className="mt-1 text-sm" style={{ color: 'var(--texto-suave)' }}>
              Quando um cliente abrir uma conversa, ela aparece aqui.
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
