import type { SituacaoDoSocket } from '../lib/ao-vivo';

const ROTULO: Record<SituacaoDoSocket, string> = {
  ao_vivo: 'Ao vivo',
  conectando: 'Conectando…',
  sem_conexao: 'Sem tempo real — atualizando a cada 10 s',
};

/**
 * Diz se a tela está recebendo em tempo real. Sem isto, socket caído parece "nenhum
 * cliente chamou" — e o atendente não tem como distinguir as duas coisas.
 */
export function IndicadorAoVivo({ situacao }: { situacao: SituacaoDoSocket }) {
  const cor =
    situacao === 'ao_vivo' ? 'var(--ok-500)' : situacao === 'conectando' ? 'var(--warn-500)' : 'var(--danger-500)';
  return (
    <span
      role="status"
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold"
      style={{ background: 'var(--superficie-2)', color: 'var(--texto-suave)' }}
    >
      <span
        aria-hidden
        className={situacao === 'ao_vivo' ? 'animate-pulse' : undefined}
        style={{ width: 8, height: 8, borderRadius: 999, background: cor, display: 'inline-block' }}
      />
      {ROTULO[situacao]}
    </span>
  );
}
