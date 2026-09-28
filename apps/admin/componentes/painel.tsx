'use client';

import type { ReactNode } from 'react';

/** Peças visuais das páginas do painel: o mesmo estilo do console, num lugar só. */

export function Titulo({
  titulo,
  descricao,
  acao,
  kicker,
}: {
  titulo: string;
  descricao: string;
  acao?: ReactNode;
  kicker?: string;
}) {
  return (
    <div className="flex flex-wrap items-end gap-4">
      <div className="mr-auto min-w-0">
        {kicker && <span className="kicker">{kicker}</span>}
        <h1 className="mt-1 text-2xl font-bold">{titulo}</h1>
        <p className="mt-1 max-w-2xl text-sm" style={{ color: 'var(--texto-suave)' }}>
          {descricao}
        </p>
      </div>
      {acao && <div className="flex flex-wrap items-center gap-2">{acao}</div>}
    </div>
  );
}

export function Cartao({ children, destaque }: { children: ReactNode; destaque?: boolean }) {
  return (
    <div
      className="cartao p-5"
      style={destaque ? { borderColor: 'var(--info-line)', boxShadow: 'var(--shadow-2)' } : undefined}
    >
      {children}
    </div>
  );
}

export function Campo({
  rotulo,
  dica,
  children,
}: {
  rotulo: string;
  dica?: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-xs font-semibold" style={{ color: 'var(--text-1)' }}>
        {rotulo}
      </span>
      <div className="mt-1.5">{children}</div>
      {dica && (
        <span className="mt-1 block text-xs" style={{ color: 'var(--texto-suave)' }}>
          {dica}
        </span>
      )}
    </label>
  );
}

/** Classe dos campos de texto, select e textarea. */
export const ENTRADA = 'alvo w-full rounded-lg border px-3 py-2 text-sm';

export function Botao({
  children,
  onClick,
  tipo = 'principal',
  desligado,
  enviar,
  titulo,
}: {
  children: ReactNode;
  onClick?: () => void;
  tipo?: 'principal' | 'secundario' | 'perigo';
  desligado?: boolean;
  enviar?: boolean;
  titulo?: string;
}) {
  const classe =
    tipo === 'principal' ? 'btn-primario' : tipo === 'perigo' ? 'btn-perigo' : 'btn-secundario';
  return (
    <button
      type={enviar ? 'submit' : 'button'}
      onClick={onClick}
      disabled={desligado}
      title={titulo}
      className={`alvo btn ${classe}`}
    >
      {children}
    </button>
  );
}

export function Aviso({ texto, tipo = 'erro' }: { texto: string | null; tipo?: 'erro' | 'ok' }) {
  if (!texto) return null;
  return (
    <p
      role={tipo === 'erro' ? 'alert' : 'status'}
      className={`mt-4 flex items-start gap-2 rounded-lg border p-3 text-sm ${
        tipo === 'erro' ? 'pilula-perigo' : 'pilula-ok'
      }`}
      style={{ fontWeight: 500 }}
    >
      <span className="ponto mt-1.5" aria-hidden="true" />
      <span>{texto}</span>
    </p>
  );
}

export function Etiqueta({
  texto,
  cor,
}: {
  texto: string;
  cor: 'ok' | 'atencao' | 'perigo' | 'neutro' | 'info' | 'roxo';
}) {
  return <span className={`pilula pilula-${cor}`}>{texto}</span>;
}

/** Um número que importa, em destaque. */
export function Indicador({
  rotulo,
  valor,
  detalhe,
  cor = 'info',
}: {
  rotulo: string;
  valor: ReactNode;
  detalhe?: ReactNode;
  cor?: 'ok' | 'atencao' | 'perigo' | 'info' | 'roxo';
}) {
  const tinta = {
    ok: 'var(--ok-500)',
    atencao: 'var(--warn-500)',
    perigo: 'var(--danger-500)',
    info: 'var(--cyan-400)',
    roxo: 'var(--purple-400)',
  }[cor];
  return (
    <div className="cartao relative overflow-hidden p-5">
      <span className="absolute inset-x-0 top-0 h-0.5" style={{ background: tinta }} aria-hidden="true" />
      <div className="text-xs font-semibold" style={{ color: 'var(--texto-suave)' }}>
        {rotulo}
      </div>
      <div className="mt-2 text-3xl font-bold tracking-tight">{valor}</div>
      {detalhe && (
        <div className="mt-1 text-xs" style={{ color: 'var(--texto-suave)' }}>
          {detalhe}
        </div>
      )}
    </div>
  );
}

/** Estado vazio: diz o que falta e oferece o próximo passo. */
export function Vazio({ titulo, texto, acao }: { titulo: string; texto: string; acao?: ReactNode }) {
  return (
    <div className="zona-envio flex flex-col items-center px-6 py-12 text-center">
      <div className="text-base font-bold">{titulo}</div>
      <p className="mt-1 max-w-md text-sm" style={{ color: 'var(--texto-suave)' }}>
        {texto}
      </p>
      {acao && <div className="mt-5">{acao}</div>}
    </div>
  );
}

export function reais(centavos: number): string {
  return (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function dataCurta(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

/** `datetime-local` (sem fuso) → ISO com o fuso do navegador. */
export function paraIso(local: string): string {
  return new Date(local).toISOString();
}

/** ISO → valor de `datetime-local`, no fuso do navegador. */
export function paraLocal(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
