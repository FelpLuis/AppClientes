'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { permite } from '@updown/contracts';
import { esquecerSessao, sessaoGuardada } from '../lib/api';
import { Icone, type NomeDoIcone } from './icones';

interface Aba {
  href: string;
  rotulo: string;
  icone: NomeDoIcone;
  /** `null`: qualquer conta do console vê. */
  permissao: string | null;
}

/**
 * As abas aparecem só para quem a API deixaria entrar. Esconder não é a barreira — cada
 * rota exige a própria permissão —, mas oferecer uma aba que responde 403 é dar
 * trabalho a quem usa para descobrir que não era com ele.
 */
const GRUPOS: { titulo: string; abas: Aba[] }[] = [
  {
    titulo: 'Operação',
    abas: [
      { href: '/', rotulo: 'Visão geral', icone: 'inicio', permissao: null },
      { href: '/fila', rotulo: 'Fila de atendimento', icone: 'fila', permissao: 'ticket.read' },
    ],
  },
  {
    titulo: 'App do assinante',
    abas: [
      { href: '/campanhas', rotulo: 'Campanhas da home', icone: 'campanha', permissao: 'campaign.write' },
      { href: '/sorteios', rotulo: 'Sorteios', icone: 'sorteio', permissao: 'raffle.read' },
      { href: '/clube', rotulo: 'Clube e descontos', icone: 'clube', permissao: 'club.write' },
      { href: '/planos', rotulo: 'Planos e preços', icone: 'planos', permissao: 'plan.write' },
      { href: '/videos', rotulo: 'Vídeos', icone: 'video', permissao: 'content.write' },
      { href: '/indicacoes', rotulo: 'Indicações', icone: 'indicacao', permissao: 'referral.write' },
    ],
  },
  {
    titulo: 'Administração',
    abas: [{ href: '/usuarios', rotulo: 'Usuários e papéis', icone: 'usuarios', permissao: 'staff.read' }],
  },
];

const CHAVE_DO_TEMA = 'updown.console.tema';

function ativa(caminho: string, href: string) {
  return href === '/' ? caminho === '/' : caminho.startsWith(href);
}

/** Tema do console. Preferência de quem está na máquina: mora no navegador. */
export function useTema() {
  const [tema, setTema] = useState<'dark' | 'light'>('dark');
  useEffect(() => {
    setTema(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
  }, []);
  function alternar() {
    const novo = tema === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = novo;
    try {
      localStorage.setItem(CHAVE_DO_TEMA, novo);
    } catch {
      // Navegador sem armazenamento: o tema vale até fechar a aba, e está tudo bem.
    }
    setTema(novo);
  }
  return { tema, alternar };
}

function iniciais(nome: string) {
  const partes = nome.trim().split(/\s+/);
  return ((partes[0]?.[0] ?? '') + (partes.length > 1 ? (partes.at(-1)?.[0] ?? '') : '')).toUpperCase() || 'U';
}

/**
 * Casco do console: lateral com a navegação e barra superior, na identidade do NOC
 * (lateral #171c64, barra #01017a). Toda página é `<Cabecalho /> <main>` — o CSS
 * (`.casco ~ main`) tira o conteúdo de baixo da lateral.
 */
export function Cabecalho() {
  const router = useRouter();
  const caminho = usePathname();
  const { tema, alternar } = useTema();
  const [nome, setNome] = useState('');
  const [papel, setPapel] = useState('');
  const [permissoes, setPermissoes] = useState<readonly string[]>([]);
  const [aberta, setAberta] = useState(false);

  useEffect(() => {
    const s = sessaoGuardada();
    if (!s) {
      router.replace('/entrar');
      return;
    }
    setNome(s.atendente.nome);
    setPapel(s.atendente.papel);
    setPermissoes(s.atendente.permissoes);
  }, [router]);

  useEffect(() => setAberta(false), [caminho]);

  const grupos = GRUPOS.map((g) => ({
    ...g,
    abas: g.abas.filter((a) => a.permissao === null || permite(permissoes, a.permissao)),
  })).filter((g) => g.abas.length > 0);

  const atual = GRUPOS.flatMap((g) => g.abas).find((a) => ativa(caminho, a.href));

  function sair() {
    esquecerSessao();
    router.replace('/entrar');
  }

  return (
    <div className="casco">
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded focus:bg-white focus:px-3 focus:py-2 focus:text-black"
      >
        Ir para o conteúdo
      </a>

      <aside className="casco-lateral" data-aberta={aberta} aria-label="Navegação do console">
        <div className="flex h-16 items-center gap-3 px-5" style={{ borderBottom: '1px solid var(--sidebar-line)' }}>
          <Link href="/" aria-label="UpDown — visão geral">
            <span className="marca-arte" aria-hidden="true" />
          </Link>
          <span
            className="ml-auto rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-widest"
            style={{ background: 'rgba(29,201,255,.16)', color: 'var(--cyan-300)' }}
          >
            Console
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 pb-4">
          {grupos.map((g) => (
            <div key={g.titulo}>
              <div className="nav-grupo">{g.titulo}</div>
              <ul className="flex flex-col gap-0.5">
                {g.abas.map((a) => (
                  <li key={a.href}>
                    <Link
                      href={a.href}
                      className="nav-item"
                      aria-current={ativa(caminho, a.href) ? 'page' : undefined}
                    >
                      <Icone nome={a.icone} />
                      {a.rotulo}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div className="flex items-center gap-3 p-4" style={{ borderTop: '1px solid var(--sidebar-line)' }}>
          <span
            className="flex h-9 w-9 flex-none items-center justify-center rounded-full text-xs font-bold"
            style={{ background: 'var(--grad-brand)' }}
            aria-hidden="true"
          >
            {iniciais(nome)}
          </span>
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-sm font-semibold">{nome || '—'}</div>
            <div className="truncate text-xs" style={{ color: 'rgba(255,255,255,.6)' }}>
              {papel}
            </div>
          </div>
          <button onClick={sair} className="botao-topo" title="Sair" aria-label="Sair do console">
            <Icone nome="sair" tamanho={16} />
          </button>
        </div>
      </aside>

      {aberta && <div className="veu so-celular" onClick={() => setAberta(false)} aria-hidden="true" />}

      <header className="casco-topo">
        <button
          className="botao-topo so-celular"
          onClick={() => setAberta(true)}
          aria-label="Abrir menu"
        >
          <Icone nome="menu" />
        </button>
        <div className="min-w-0 leading-tight">
          <div className="text-[10px] font-extrabold uppercase tracking-[.12em]" style={{ color: 'var(--cyan-300)' }}>
            App do Assinante
          </div>
          <div className="truncate text-[15px] font-bold">{atual?.rotulo ?? 'Console'}</div>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={alternar}
            className="botao-topo"
            aria-label={tema === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'}
            title={tema === 'dark' ? 'Tema claro' : 'Tema escuro'}
          >
            <Icone nome={tema === 'dark' ? 'sol' : 'lua'} tamanho={16} />
          </button>
          <button onClick={sair} className="botao-topo so-desktop">
            <Icone nome="sair" tamanho={16} />
            Sair
          </button>
        </div>
      </header>
    </div>
  );
}
