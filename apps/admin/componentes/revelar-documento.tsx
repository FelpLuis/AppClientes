'use client';

import { useState } from 'react';
import { api, ErroDaApi } from '../lib/api';

/**
 * Revelar o documento exige justificativa e gera auditoria (§6.3).
 *
 * O atrito é o ponto, não um efeito colateral: sem ele, "o atendente pode ver" nunca
 * vira "o atendente respondeu por ter visto". Em todo o resto do console o documento
 * aparece mascarado.
 */
export function RevelarDocumento({ clienteId }: { clienteId: string }) {
  const [aberto, setAberto] = useState(false);
  const [justificativa, setJustificativa] = useState('');
  const [documento, setDocumento] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  if (documento) {
    return (
      <span
        className="rounded-lg px-3 py-2 font-mono text-sm"
        style={{ background: 'var(--atencao-fundo)', color: 'var(--atencao)' }}
        title="Esta consulta ficou registrada na auditoria"
      >
        {documento}
      </span>
    );
  }

  if (!aberto) {
    return (
      <button
        onClick={() => setAberto(true)}
        className="alvo rounded-lg border px-3 text-sm"
        style={{ borderColor: 'var(--borda)', background: 'var(--superficie)' }}
      >
        Revelar documento
      </button>
    );
  }

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setErro(null);
        try {
          const r = await api.revelarDocumento(clienteId, justificativa);
          setDocumento(r.documento);
        } catch (err) {
          setErro(err instanceof ErroDaApi ? err.message : 'Não deu certo.');
        }
      }}
      className="flex items-start gap-2"
    >
      <div>
        <input
          autoFocus
          value={justificativa}
          onChange={(e) => setJustificativa(e.target.value)}
          placeholder="Por que precisa ver o documento?"
          className="alvo w-72 rounded-lg border px-3 text-sm"
          style={{ borderColor: 'var(--borda)' }}
        />
        {erro ? (
          <p className="mt-1 text-xs" style={{ color: 'var(--perigo)' }}>
            {erro}
          </p>
        ) : (
          <p className="mt-1 text-[11px]" style={{ color: 'var(--texto-suave)' }}>
            Fica registrado na auditoria, com o seu nome.
          </p>
        )}
      </div>
      <button
        type="submit"
        disabled={justificativa.trim().length < 10}
        className="alvo rounded-lg px-4 text-sm font-bold text-white disabled:opacity-40"
        style={{ background: 'var(--marca-vivid)' }}
      >
        Revelar
      </button>
    </form>
  );
}
