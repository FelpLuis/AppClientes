import type { VerificacaoDeSorteio } from '@updown/contracts';
import { Conferencia } from './conferencia';

/**
 * Página pública de verificação do sorteio (§9.2).
 *
 * **Não exige login, e isso é o ponto.** Quem mais desconfia de uma campanha é quem
 * ainda não é cliente; pedir para entrar antes de conferir seria pedir para confiar
 * na empresa antes de poder verificá-la.
 *
 * Ela vive no console (Next.js) e não no app porque precisa abrir num link — colado
 * num grupo de WhatsApp, mandado ao Procon, aberto pelo advogado do cliente.
 *
 * Renderizada no servidor a cada acesso: a prova é pequena, e uma página estática
 * cacheada mostraria "ainda não revelado" depois da revelação.
 */
export const dynamic = 'force-dynamic';

/**
 * Título próprio: esta página é pública e não é o console.
 *
 * Sem isto ela herdava "Console do atendente — UpDown" do layout — quem recebesse o
 * link concluiria que estava olhando uma tela interna da empresa, que é o oposto do
 * que ela quer dizer.
 */
export const metadata = {
  title: 'Verificação do sorteio — UpDown Internet',
  description: 'Confira você mesmo o resultado do sorteio, passo a passo.',
};

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';

async function buscar(id: string): Promise<VerificacaoDeSorteio | null> {
  const r = await fetch(`${API}/raffles/${id}/verify`, { cache: 'no-store' });
  if (!r.ok) return null;
  return (await r.json()) as VerificacaoDeSorteio;
}

export default async function Verificar({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await buscar(id);

  if (!v) {
    return (
      <main className="mx-auto max-w-3xl px-6 py-16">
        <h1 className="text-2xl font-bold">Sorteio não encontrado</h1>
        <p className="mt-2" style={{ color: 'var(--texto-suave)' }}>
          Confira o link. Se ele veio de uma mensagem, pode ter sido cortado no meio.
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <header>
        <p className="text-xs font-bold tracking-widest" style={{ color: 'var(--marca-vivid)' }}>
          UPDOWN INTERNET · VERIFICAÇÃO PÚBLICA
        </p>
        <h1 className="mt-1 text-3xl font-bold">{v.titulo}</h1>
        <p className="mt-1 text-lg">{v.premio}</p>
      </header>

      {/*
        O aviso de simulação vem ANTES de tudo e em tamanho grande. Um diretor, um
        cliente ou um fiscal que abrir esta página tem que saber em dois segundos que
        nada está sendo distribuído — sem precisar ler o regulamento até o fim.
      */}
      {v.simulado && (
        <div
          className="mt-6 rounded-lg border-2 p-4"
          style={{ borderColor: 'var(--atencao)', background: 'var(--atencao-fundo)' }}
        >
          <p className="text-base font-extrabold" style={{ color: 'var(--atencao)' }}>
            SIMULAÇÃO — nenhum prêmio está sendo distribuído
          </p>
          <p className="mt-1 text-sm" style={{ color: 'var(--atencao)' }}>
            Promoção comercial por sorteio depende de autorização prévia da Secretaria de
            Prêmios e Apostas do Ministério da Fazenda. Enquanto o número da autorização não
            aparecer aqui, este sorteio existe apenas para demonstrar o mecanismo.
          </p>
        </div>
      )}

      {v.numeroDaAutorizacao && (
        <p className="mt-4 text-sm" style={{ color: 'var(--texto-suave)' }}>
          Autorização SPA/MF nº <strong>{v.numeroDaAutorizacao}</strong>
        </p>
      )}

      <section className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Numero rotulo="Participantes" valor={String(v.participantes)} />
        <Numero rotulo="Situação" valor={ROTULO_STATUS[v.status] ?? v.status} />
        <Numero
          rotulo="Bilhete sorteado"
          valor={v.ganhador ? `#${v.ganhador.bilhete}` : '—'}
        />
        <Numero rotulo="Ganhador" valor={v.ganhador?.nome ?? '—'} />
      </section>

      {v.prova ? (
        <Conferencia prova={v.prova} />
      ) : (
        <section className="mt-8 rounded-lg border p-5" style={{ borderColor: 'var(--borda)', background: 'var(--superficie)' }}>
          <h2 className="text-lg font-bold">A prova ainda não está completa</h2>
          <p className="mt-2 text-sm" style={{ color: 'var(--texto-suave)' }}>
            {v.ganhador
              ? 'O sorteio já foi apurado, mas a semente ainda não foi revelada. Assim que ela for publicada, esta página mostra a conta inteira e você mesmo pode refazê-la.'
              : 'Este sorteio ainda não foi apurado. A semente foi comprometida antes do período — o hash dela já está publicado e não muda mais.'}
          </p>
        </section>
      )}

      {v.urlDoSnapshot && (
        <section className="mt-8">
          <h2 className="text-lg font-bold">Lista de participantes</h2>
          <p className="mt-1 text-sm" style={{ color: 'var(--texto-suave)' }}>
            Cada linha é um bilhete. O contrato aparece como identificador, nunca como nome ou
            documento — conferir o sorteio não exige saber quem são as pessoas.
          </p>
          <pre
            className="mt-3 overflow-x-auto rounded-lg p-4 text-xs"
            style={{ background: 'var(--superficie-2)', border: '1px solid var(--borda)' }}
          >
            {v.amostraDoSnapshot.join('\n')}
            {v.amostraDoSnapshot.length > 0 && '\n…'}
          </pre>
          <a
            className="mt-3 inline-block rounded px-4 py-2 text-sm font-semibold text-white"
            style={{ background: 'var(--marca-vivid)' }}
            href={`${API}${v.urlDoSnapshot}`}
          >
            Baixar o CSV completo
          </a>
          <p className="mt-2 text-xs" style={{ color: 'var(--texto-suave)' }}>
            Confira por fora com <code>sha256sum elegiveis.csv</code>. O resultado tem que ser
            igual ao hash publicado acima.
          </p>
        </section>
      )}

      <section className="mt-10">
        <h2 className="text-lg font-bold">Regulamento</h2>
        <pre
          className="mt-3 whitespace-pre-wrap rounded-lg p-4 text-sm"
          style={{ background: 'var(--superficie)', border: '1px solid var(--borda)' }}
        >
          {v.regrasMd}
        </pre>
      </section>

      <footer className="mt-12 text-xs" style={{ color: 'var(--texto-suave)' }}>
        Esta página não exige login de propósito: um sorteio que só a empresa consegue
        conferir não vale mais do que a palavra da empresa.
      </footer>
    </main>
  );
}

const ROTULO_STATUS: Record<string, string> = {
  rascunho: 'Em preparação',
  comprometido: 'Semente comprometida',
  aberto: 'Aberto',
  sorteado: 'Sorteado',
  cancelado: 'Cancelado',
};

function Numero({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div
      className="rounded-lg p-4"
      style={{ background: 'var(--superficie)', border: '1px solid var(--borda)' }}
    >
      <p className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--texto-suave)' }}>
        {rotulo}
      </p>
      <p className="mt-1 text-xl font-bold">{valor}</p>
    </div>
  );
}
