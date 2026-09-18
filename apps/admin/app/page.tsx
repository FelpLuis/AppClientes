import { ROTULO_CANAL, SELO_DEMO } from '@updown/contracts';

/**
 * Esqueleto do console. A fila de chamados, o chat e o painel de auditoria sao da
 * sessao 4 — esta pagina existe para provar que o pacote sobe, importa os
 * contratos compartilhados e faz parte do `pnpm dev`.
 */
export default function Home() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-bold tracking-wide text-amber-800">
        {SELO_DEMO}
      </span>
      <h1 className="mt-4 text-3xl font-semibold">Console do atendente</h1>
      <p className="mt-2 text-slate-600">
        Esqueleto da sessao 1. A fila, o chat e o painel de auditoria chegam na sessao 4.
      </p>

      <h2 className="mt-10 text-sm font-semibold uppercase tracking-wide text-slate-500">
        Canais de atendimento
      </h2>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {Object.entries(ROTULO_CANAL).map(([chave, rotulo]) => (
          <li key={chave} className="rounded border border-slate-200 bg-white px-4 py-3">
            {rotulo}
          </li>
        ))}
      </ul>
    </main>
  );
}
