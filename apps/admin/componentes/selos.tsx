/** Selo de conta empresarial — a mesma promessa que o app faz ao cliente. */
export function SeloEmpresarial() {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold text-white"
      style={{ background: 'linear-gradient(90deg, var(--marca-vivid), var(--marca-roxo))' }}
      title="CNPJ: prioridade 1 em vendas e suporte"
    >
      CNPJ
    </span>
  );
}

/** Dado vindo de adaptador falso. Nunca deixe sumir. */
export function SeloDemo() {
  return (
    <span
      className="rounded px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide"
      style={{ background: 'var(--atencao-fundo)', color: 'var(--atencao)' }}
    >
      DEMO
    </span>
  );
}

export function PastilhaDePrioridade({ prioridade }: { prioridade: number }) {
  const cor =
    prioridade === 1
      ? { background: 'var(--perigo-fundo)', color: 'var(--perigo)' }
      : prioridade === 2
        ? { background: 'var(--atencao-fundo)', color: 'var(--atencao)' }
        : { background: 'var(--superficie-2)', color: 'var(--texto-suave)' };

  return (
    <span className="rounded px-1.5 py-0.5 text-[11px] font-bold" style={cor}>
      P{prioridade}
    </span>
  );
}

export function SeloDeSla({ estourado, venceEm }: { estourado: boolean; venceEm: string | null }) {
  if (!venceEm) return null;
  return (
    <span
      className="rounded px-1.5 py-0.5 text-[11px] font-semibold"
      style={
        estourado
          ? { background: 'var(--perigo-fundo)', color: 'var(--perigo)' }
          : { background: 'var(--sucesso-fundo)', color: 'var(--sucesso)' }
      }
      title={`SLA vence em ${new Date(venceEm).toLocaleString('pt-BR')}`}
    >
      {estourado ? 'SLA estourado' : 'no prazo'}
    </span>
  );
}
