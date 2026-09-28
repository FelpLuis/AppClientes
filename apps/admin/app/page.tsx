'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { CampanhaNoPainel, ItemDaFila, SorteioNoConsole } from '@updown/contracts';
import { permite } from '@updown/contracts';
import { Cabecalho } from '../componentes/cabecalho';
import { Icone, type NomeDoIcone } from '../componentes/icones';
import { Indicador } from '../componentes/painel';
import { api, sessaoGuardada } from '../lib/api';

interface Atalho {
  href: string;
  titulo: string;
  texto: string;
  icone: NomeDoIcone;
  permissao: string;
}

const ATALHOS: Atalho[] = [
  { href: '/campanhas', titulo: 'Campanhas da home', texto: 'Suba a arte de um sorteio, promoção ou aviso de manutenção.', icone: 'campanha', permissao: 'campaign.write' },
  { href: '/fila', titulo: 'Fila de atendimento', texto: 'Conversas por prioridade, com SLA e histórico do cliente.', icone: 'fila', permissao: 'ticket.read' },
  { href: '/sorteios', titulo: 'Sorteios', texto: 'Crie, comprometa e apure com prova pública.', icone: 'sorteio', permissao: 'raffle.read' },
  { href: '/clube', titulo: 'Clube e descontos', texto: 'Parceiros, ofertas e acessos do balcão.', icone: 'clube', permissao: 'club.write' },
  { href: '/videos', titulo: 'Vídeos', texto: 'Tutoriais do app, com capa e publicação.', icone: 'video', permissao: 'content.write' },
  { href: '/indicacoes', titulo: 'Indicações', texto: 'Aprove, recuse e credite o indique-e-ganhe.', icone: 'indicacao', permissao: 'referral.write' },
  { href: '/usuarios', titulo: 'Usuários e papéis', texto: 'Quem entra no console e o que cada um pode.', icone: 'usuarios', permissao: 'staff.read' },
];

function saudacao() {
  const h = new Date().getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

/**
 * Visão geral: a primeira tela depois do login.
 *
 * Cada número só é buscado se a conta tem a permissão da área — pedir e esconder o
 * 403 seria tráfego à toa e erro no log da API.
 */
export default function VisaoGeral() {
  const [nome, setNome] = useState('');
  const [permissoes, setPermissoes] = useState<readonly string[]>([]);
  const [fila, setFila] = useState<ItemDaFila[] | null>(null);
  const [campanhas, setCampanhas] = useState<CampanhaNoPainel[] | null>(null);
  const [sorteios, setSorteios] = useState<SorteioNoConsole[] | null>(null);

  useEffect(() => {
    const s = sessaoGuardada();
    if (!s) return;
    const p = s.atendente.permissoes;
    setNome(s.atendente.nome.split(' ')[0] ?? '');
    setPermissoes(p);
    if (permite(p, 'ticket.read')) api.fila().then(setFila).catch(() => setFila([]));
    if (permite(p, 'campaign.write')) api.campanhas().then(setCampanhas).catch(() => setCampanhas([]));
    if (permite(p, 'raffle.read')) api.sorteios().then(setSorteios).catch(() => setSorteios([]));
  }, []);

  const carregando = <span className="esqueleto inline-block h-8 w-12 align-middle" />;
  const noAr = campanhas?.filter((c) => c.situacao === 'no_ar') ?? [];
  const sorteioAtivo = sorteios?.find((s) => s.proximoPasso !== 'concluido');
  const atalhos = ATALHOS.filter((a) => permite(permissoes, a.permissao));

  return (
    <>
      <Cabecalho />
      <main id="conteudo" className="mx-auto max-w-7xl p-6 lg:p-8">
        <section
          className="relative overflow-hidden rounded-2xl p-6 text-white lg:p-8"
          style={{ background: 'linear-gradient(120deg, #01017a 0%, #0b3fb8 55%, #0b74ff 100%)', boxShadow: 'var(--shadow-2)' }}
        >
          <div
            className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full"
            style={{ background: 'radial-gradient(circle, rgba(29,201,255,.45), transparent 70%)' }}
            aria-hidden="true"
          />
          <span className="text-[10px] font-extrabold uppercase tracking-[.12em]" style={{ color: 'var(--cyan-300)' }}>
            Console do App do Assinante
          </span>
          <h1 className="mt-2 text-3xl font-bold">
            {saudacao()}
            {nome ? `, ${nome}` : ''}.
          </h1>
          <p className="mt-2 max-w-xl text-sm text-white/80">
            Daqui você cuida do que o assinante vê no app — campanhas da home, sorteios,
            clube e vídeos — e acompanha a fila de atendimento.
          </p>
          {permite(permissoes, 'campaign.write') && (
            <Link href="/campanhas" className="btn mt-5 h-11 bg-white px-5" style={{ color: '#01017a' }}>
              <Icone nome="mais" tamanho={16} />
              Nova campanha na home
            </Link>
          )}
        </section>

        <section className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Indicadores">
          {permite(permissoes, 'ticket.read') && (
            <Indicador
              rotulo="Na fila agora"
              valor={fila ? fila.length : carregando}
              detalhe={fila ? `${fila.filter((f) => f.slaEstourado).length} com SLA estourado` : ' '}
              cor={fila?.some((f) => f.slaEstourado) ? 'perigo' : 'info'}
            />
          )}
          {permite(permissoes, 'campaign.write') && (
            <Indicador
              rotulo="Campanhas no ar"
              valor={campanhas ? noAr.length : carregando}
              detalhe={
                campanhas
                  ? `${campanhas.filter((c) => c.situacao === 'agendada').length} agendadas · ${campanhas.filter((c) => c.situacao === 'rascunho').length} rascunhos`
                  : ' '
              }
              cor="ok"
            />
          )}
          {permite(permissoes, 'campaign.write') && (
            <Indicador
              rotulo="Avisos de manutenção"
              valor={campanhas ? noAr.filter((c) => c.tipo === 'manutencao').length : carregando}
              detalhe="no ar na home do app"
              cor="atencao"
            />
          )}
          {permite(permissoes, 'raffle.read') && (
            <Indicador
              rotulo="Sorteio em andamento"
              valor={sorteios ? (sorteioAtivo ? sorteioAtivo.participantes : '—') : carregando}
              detalhe={sorteioAtivo ? `${sorteioAtivo.titulo} · participantes` : sorteios ? 'nenhum aberto' : ' '}
              cor="roxo"
            />
          )}
        </section>

        {campanhas && noAr.length > 0 && (
          <section className="mt-8">
            <div className="mb-3 flex items-end">
              <div>
                <span className="kicker">Home do app</span>
                <h2 className="text-lg font-bold">No ar agora</h2>
              </div>
              <Link href="/campanhas" className="ml-auto flex items-center gap-1 text-sm font-semibold" style={{ color: 'var(--info-text)' }}>
                Gerenciar <Icone nome="seta" tamanho={14} />
              </Link>
            </div>
            <div className="flex snap-x gap-4 overflow-x-auto pb-2">
              {noAr.map((c) => (
                <Link
                  key={c.id}
                  href="/campanhas"
                  className="cartao cartao-interativo w-72 flex-none snap-start overflow-hidden"
                >
                  <div className="aspect-video" style={{ background: 'var(--surface-2)' }}>
                    {c.imagemUrl && (
                      <img src={c.imagemUrl} alt={c.titulo} className="h-full w-full object-cover" />
                    )}
                  </div>
                  <div className="truncate p-3 text-sm font-semibold">{c.titulo}</div>
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className="mt-8">
          <span className="kicker">Atalhos</span>
          <h2 className="text-lg font-bold">O que você quer fazer?</h2>
          <div className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {atalhos.map((a) => (
              <Link key={a.href} href={a.href} className="cartao cartao-interativo group flex items-start gap-4 p-5">
                <span
                  className="flex h-11 w-11 flex-none items-center justify-center rounded-xl"
                  style={{ background: 'var(--grad-brand-soft)', color: 'var(--info-text)', border: '1px solid var(--info-line)' }}
                >
                  <Icone nome={a.icone} tamanho={20} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{a.titulo}</span>
                  <span className="mt-0.5 block text-sm" style={{ color: 'var(--texto-suave)' }}>
                    {a.texto}
                  </span>
                </span>
                <span className="mt-1 transition-transform group-hover:translate-x-1" style={{ color: 'var(--texto-suave)' }}>
                  <Icone nome="seta" tamanho={16} />
                </span>
              </Link>
            ))}
          </div>
        </section>
      </main>
    </>
  );
}
