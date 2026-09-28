'use client';

import type { ProvaDoSorteio } from '@updown/contracts';
import { useEffect, useState } from 'react';

/**
 * A conta, refeita **no navegador de quem está olhando**.
 *
 * Esta é a diferença entre "publicamos uma prova" e "você pode conferir": o servidor
 * manda as entradas, e é o `crypto.subtle` do navegador do visitante que calcula o
 * SHA-256 e o HMAC. Nenhum resultado exibido aqui vem pronto da API — se a empresa
 * mentisse em qualquer campo, a linha correspondente ficaria vermelha na tela da
 * pessoa, sem ela precisar instalar nada.
 */
export function Conferencia({ prova }: { prova: ProvaDoSorteio }) {
  const [resultado, setResultado] = useState<Refeito | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    refazer(prova).then(setResultado).catch((e: unknown) => {
      setErro(e instanceof Error ? e.message : 'Não consegui refazer a conta neste navegador.');
    });
  }, [prova]);

  return (
    <section className="mt-8">
      <h2 className="text-lg font-bold">A conta, refeita agora no seu navegador</h2>
      <p className="mt-1 text-sm" style={{ color: 'var(--texto-suave)' }}>
        Os números abaixo não vêm prontos do nosso servidor: eles são calculados aqui, nesta
        página, a partir do que foi publicado. Confira você mesmo.
      </p>

      <pre
        className="mt-4 overflow-x-auto rounded-lg p-4 text-sm font-bold"
        style={{ background: 'var(--marca-navy)', color: 'white' }}
      >
        bilhete = (HMAC-SHA256(semente, &quot;entropia|lista&quot;) mod N) + 1
      </pre>

      {erro && (
        <p className="mt-4 text-sm" style={{ color: 'var(--perigo)' }}>
          {erro}
        </p>
      )}

      <ol className="mt-6 space-y-5">
        <Passo
          numero={1}
          titulo="A semente revelada é a mesma que foi comprometida antes do período"
          porQue="Se a empresa pudesse trocar a semente depois de ver quem entrou, ela escolheria o ganhador. O hash abaixo foi publicado antes, e não muda."
          confere={resultado ? resultado.commitConfere : null}
        >
          <Campo rotulo="Semente revelada" valor={prova.seed} />
          <Campo rotulo="Publicado antes (sha256 da semente)" valor={prova.commitHash} />
          <Campo
            rotulo="Calculado aqui (sha256 da semente revelada)"
            valor={resultado?.shaDaSeed ?? 'calculando…'}
            destaque
          />
          <Campo rotulo="Comprometido em" valor={emPtBr(prova.commitPublicadoEm)} />
          <Campo rotulo="Revelado em" valor={emPtBr(prova.seedReveladoEm)} />
        </Passo>

        <Passo
          numero={2}
          titulo="A lista de participantes é a que foi congelada no fechamento"
          porQue="O hash da lista entra na conta. Acrescentar um participante depois de ver o número sorteado mudaria o resultado — e quebraria esta conferência."
        >
          <Campo rotulo="sha256 da lista (CSV)" valor={prova.snapshotSha256} />
          <Campo rotulo="Congelada em" valor={emPtBr(prova.snapshotTiradoEm)} />
          <Campo rotulo="Participantes (N)" valor={String(prova.n)} />
        </Passo>

        <Passo
          numero={3}
          titulo="A entropia pública é imprevisível para todo mundo, inclusive para nós"
          porQue="Em produção é o resultado da Loteria Federal da data do sorteio: ninguém consegue prever nem encomendar."
        >
          <Campo rotulo="Entropia" valor={prova.entropia} />
          <Campo rotulo="Fonte" valor={prova.entropiaFonte} />
          <Campo rotulo="Publicada em" valor={emPtBr(prova.entropiaPublicadaEm)} />
        </Passo>

        <Passo
          numero={4}
          titulo="O HMAC calculado aqui é o mesmo que publicamos"
          porQue="Esta é a linha que prova o resultado. O seu navegador acabou de calcular o HMAC com a semente revelada e a mensagem publicada."
          confere={resultado ? resultado.hmacConfere : null}
        >
          <Campo rotulo="Mensagem que entra no HMAC" valor={prova.mensagem} />
          <Campo rotulo="Publicado" valor={prova.hmacHex} />
          <Campo rotulo="Calculado aqui" valor={resultado?.hmac ?? 'calculando…'} destaque />
        </Passo>

        <Passo
          numero={5}
          titulo="O bilhete sorteado sai do resto da divisão"
          porQue="O HMAC é um número de 256 bits. O resto da divisão por N escolhe o bilhete, e o +1 existe porque bilhete começa em 1."
          confere={resultado ? resultado.bilheteConfere : null}
        >
          <Campo rotulo="HMAC em decimal, mod N" valor={prova.restoDecimal} />
          <Campo rotulo="Publicado" valor={`bilhete ${prova.bilheteVencedor}`} />
          <Campo
            rotulo="Calculado aqui"
            valor={resultado ? `bilhete ${resultado.bilhete}` : 'calculando…'}
            destaque
          />
        </Passo>
      </ol>

      {resultado && (
        <div
          className="mt-8 rounded-lg p-5"
          style={
            resultado.tudoConfere
              ? { background: 'var(--sucesso-fundo)', border: '2px solid var(--sucesso)' }
              : { background: 'var(--perigo-fundo)', border: '2px solid var(--perigo)' }
          }
        >
          <p
            className="text-lg font-extrabold"
            style={{ color: resultado.tudoConfere ? 'var(--sucesso)' : 'var(--perigo)' }}
          >
            {resultado.tudoConfere
              ? `Confere: o bilhete ${resultado.bilhete} é o vencedor.`
              : 'A conta NÃO fecha. Algum valor publicado foi alterado.'}
          </p>
          <p className="mt-1 text-sm" style={{ color: 'var(--texto-suave)' }}>
            {resultado.tudoConfere
              ? 'Os cinco passos foram recalculados neste navegador e batem com o que foi publicado.'
              : 'Guarde esta tela e fale com a gente pelo app: alguma coisa está errada e queremos saber.'}
          </p>
        </div>
      )}
    </section>
  );
}

interface Refeito {
  shaDaSeed: string;
  hmac: string;
  bilhete: number;
  commitConfere: boolean;
  hmacConfere: boolean;
  bilheteConfere: boolean;
  tudoConfere: boolean;
}

async function refazer(prova: ProvaDoSorteio): Promise<Refeito> {
  const shaDaSeed = paraHex(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(prova.seed)),
  );

  const chave = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(prova.seed),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const hmac = paraHex(
    await crypto.subtle.sign('HMAC', chave, new TextEncoder().encode(prova.mensagem)),
  );

  // BigInt e não Number: o HMAC tem 256 bits e `Number` perde precisão acima de 2^53.
  // Um resto calculado com precisão perdida daria um bilhete errado e faria esta
  // página acusar fraude onde não há.
  const bilhete = Number(BigInt(`0x${hmac}`) % BigInt(prova.n)) + 1;

  const commitConfere = shaDaSeed === prova.commitHash;
  const hmacConfere = hmac === prova.hmacHex;
  const bilheteConfere = bilhete === prova.bilheteVencedor;

  return {
    shaDaSeed,
    hmac,
    bilhete,
    commitConfere,
    hmacConfere,
    bilheteConfere,
    tudoConfere: commitConfere && hmacConfere && bilheteConfere,
  };
}

function paraHex(b: ArrayBuffer): string {
  return [...new Uint8Array(b)].map((n) => n.toString(16).padStart(2, '0')).join('');
}

function emPtBr(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

function Passo({
  numero,
  titulo,
  porQue,
  confere,
  children,
}: {
  numero: number;
  titulo: string;
  porQue: string;
  confere?: boolean | null;
  children: React.ReactNode;
}) {
  return (
    <li
      className="rounded-lg p-5"
      style={{
        background: 'var(--superficie)',
        border: `1px solid ${confere === false ? 'var(--perigo)' : 'var(--borda)'}`,
      }}
    >
      <div className="flex items-start gap-3">
        <span
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
          style={{ background: 'var(--marca-vivid)' }}
        >
          {numero}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-bold">{titulo}</h3>
            {confere === true && (
              <span
                className="rounded px-2 py-0.5 text-[11px] font-bold"
                style={{ background: 'var(--sucesso-fundo)', color: 'var(--sucesso)' }}
              >
                confere
              </span>
            )}
            {confere === false && (
              <span
                className="rounded px-2 py-0.5 text-[11px] font-bold"
                style={{ background: 'var(--perigo-fundo)', color: 'var(--perigo)' }}
              >
                NÃO confere
              </span>
            )}
          </div>
          <p className="mt-1 text-sm" style={{ color: 'var(--texto-suave)' }}>
            {porQue}
          </p>
          <dl className="mt-3 space-y-1.5">{children}</dl>
        </div>
      </div>
    </li>
  );
}

function Campo({ rotulo, valor, destaque }: { rotulo: string; valor: string; destaque?: boolean }) {
  return (
    <div className="grid grid-cols-1 gap-0.5 sm:grid-cols-[minmax(0,15rem)_1fr] sm:gap-3">
      <dt className="text-xs font-semibold" style={{ color: 'var(--texto-suave)' }}>
        {rotulo}
      </dt>
      <dd
        className="break-all font-mono text-xs"
        style={destaque ? { color: 'var(--marca-vivid)', fontWeight: 700 } : undefined}
      >
        {valor}
      </dd>
    </div>
  );
}
