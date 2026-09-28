'use client';

import type { LinhaDoTempoDeAuditoria } from '@updown/contracts';
import { dataEHora } from '../lib/formato';

/**
 * Visualizador de auditoria (§5.3).
 *
 * O que faz esta tela valer alguma coisa não é a lista: é a faixa do topo dizendo se
 * a cadeia **fecha**. Cada evento traz o hash e o hash anterior, e o servidor recalcula
 * os dois vínculos antes de responder. Auditoria que ninguém consegue conferir é um
 * log com nome bonito.
 */
export function LinhaDoTempo({ dados }: { dados: LinhaDoTempoDeAuditoria }) {
  return (
    <section>
      <div
        className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border p-4"
        style={{
          background: dados.cadeiaIntegra ? 'var(--sucesso-fundo)' : 'var(--perigo-fundo)',
          borderColor: dados.cadeiaIntegra ? 'var(--ok-line)' : 'var(--danger-line)',
        }}
      >
        <span
          className="flex h-9 w-9 items-center justify-center rounded-full text-lg text-white"
          style={{ background: dados.cadeiaIntegra ? 'var(--ok-500)' : 'var(--danger-500)' }}
          aria-hidden
        >
          {dados.cadeiaIntegra ? '✓' : '!'}
        </span>
        <div>
          <p className="font-bold" style={{ color: dados.cadeiaIntegra ? 'var(--sucesso)' : 'var(--perigo)' }}>
            {dados.cadeiaIntegra
              ? 'Cadeia íntegra: nenhum evento foi alterado depois de gravado'
              : 'Cadeia quebrada: há evento alterado depois de gravado'}
          </p>
          <p className="text-xs" style={{ color: 'var(--texto-suave)' }}>
            {dados.elosConferidos} elo(s) conferidos agora, recalculando o hash de cada um.
          </p>
        </div>
      </div>

      {dados.quebras.length > 0 && (
        <ul className="mb-4 space-y-1">
          {dados.quebras.map((q) => (
            <li
              key={q.id}
              className="rounded-lg p-2 text-sm"
              style={{ background: 'var(--perigo-fundo)', color: 'var(--perigo)' }}
            >
              Evento {q.id}: {q.motivo}
            </li>
          ))}
        </ul>
      )}

      <ol className="relative space-y-0 border-l-2 pl-6" style={{ borderColor: 'var(--borda)' }}>
        {dados.eventos.map((e) => (
          <li key={e.id} className="relative pb-5">
            <span
              className="absolute -left-[31px] top-1.5 h-3 w-3 rounded-full border-2 border-white"
              style={{ background: corDoAutor(e.autorTipo) }}
              aria-hidden
            />
            <div className="flex flex-wrap items-baseline gap-2">
              <strong className="text-sm">{e.resumo}</strong>
              <span className="text-xs" style={{ color: 'var(--texto-suave)' }}>
                {dataEHora(e.ocorridoEm)}
              </span>
            </div>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--texto-suave)' }}>
              {e.autor} · {rotuloDoAutor(e.autorTipo)}
              {e.ip ? ` · ${e.ip}` : ''}
            </p>
            <details className="mt-1">
              <summary
                className="cursor-pointer text-[11px] underline"
                style={{ color: 'var(--texto-suave)' }}
              >
                hash e rastro
              </summary>
              <dl className="mt-1 space-y-0.5 font-mono text-[10px]" style={{ color: 'var(--texto-suave)' }}>
                <div>
                  <dt className="inline font-sans">ação: </dt>
                  <dd className="inline">{e.acao}</dd>
                </div>
                <div>
                  <dt className="inline font-sans">hash: </dt>
                  <dd className="inline break-all">{e.hash}</dd>
                </div>
                <div>
                  <dt className="inline font-sans">anterior: </dt>
                  <dd className="inline break-all">{e.hashAnterior}</dd>
                </div>
                <div>
                  <dt className="inline font-sans">request: </dt>
                  <dd className="inline">{e.requestId}</dd>
                </div>
              </dl>
            </details>
          </li>
        ))}
      </ol>

      {dados.eventos.length === 0 && (
        <p className="text-sm" style={{ color: 'var(--texto-suave)' }}>
          Nenhum evento registrado para este cliente ainda.
        </p>
      )}
    </section>
  );
}

function corDoAutor(tipo: string): string {
  return tipo === 'staff'
    ? 'var(--marca-vivid)'
    : tipo === 'customer'
      ? 'var(--marca-up)'
      : tipo === 'ai'
        ? 'var(--marca-roxo)'
        : 'var(--texto-suave)';
}

function rotuloDoAutor(tipo: string): string {
  return tipo === 'staff'
    ? 'atendimento'
    : tipo === 'customer'
      ? 'cliente'
      : tipo === 'ai'
        ? 'assistente'
        : 'sistema';
}
