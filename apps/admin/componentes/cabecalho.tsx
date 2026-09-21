'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { esquecerSessao, sessaoGuardada } from '../lib/api';

export function Cabecalho() {
  const router = useRouter();
  const caminho = usePathname();
  const [nome, setNome] = useState('');
  const [papel, setPapel] = useState('');

  useEffect(() => {
    const s = sessaoGuardada();
    if (!s) {
      router.replace('/entrar');
      return;
    }
    setNome(s.atendente.nome);
    setPapel(s.atendente.papel);
  }, [router]);

  return (
    <header
      className="flex items-center gap-4 px-6 py-3 text-white"
      style={{ background: 'var(--marca-navy)' }}
    >
      <Link href="/fila" className="text-base font-bold">
        UpDown · Console
      </Link>

      <nav className="flex gap-1 text-sm">
        <Link
          href="/fila"
          className="rounded px-3 py-1.5"
          style={{ background: caminho === '/fila' ? 'rgba(255,255,255,.16)' : 'transparent' }}
        >
          Fila
        </Link>
        <Link
          href="/sorteios"
          className="rounded px-3 py-1.5"
          style={{ background: caminho === '/sorteios' ? 'rgba(255,255,255,.16)' : 'transparent' }}
        >
          Sorteios
        </Link>
      </nav>

      <div className="ml-auto flex items-center gap-3 text-sm">
        <span className="opacity-90">
          {nome} <span className="opacity-60">· {papel}</span>
        </span>
        <button
          onClick={() => {
            esquecerSessao();
            router.replace('/entrar');
          }}
          className="rounded px-3 py-1.5 text-xs"
          style={{ background: 'rgba(255,255,255,.16)' }}
        >
          Sair
        </button>
      </div>
    </header>
  );
}
