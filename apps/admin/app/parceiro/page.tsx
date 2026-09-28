'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import type { CupomNoParceiro, PainelDoParceiro } from '@updown/contracts';
import {
  api,
  ErroDaApi,
  esquecerSessaoDoParceiro,
  sessaoDoParceiro,
} from '../../lib/api';

/**
 * Painel do parceiro (§10).
 *
 * A tela inteira mostra **primeiro nome e código**. Não existe coluna de documento,
 * telefone, endereço ou contrato — e isso não é uma escolha de layout: a RLS impede o
 * parceiro de ler `customers`, então um campo desses aqui viria vazio de qualquer
 * jeito. A tela combina com o que o banco permite.
 */
export default function Parceiro() {
  const router = useRouter();
  const [painel, setPainel] = useState<PainelDoParceiro | null>(null);
  const [cupons, setCupons] = useState<CupomNoParceiro[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);

  const carregar = useCallback(async () => {
    try {
      const [p, c] = await Promise.all([api.painelDoParceiro(), api.cuponsDoParceiro()]);
      setPainel(p);
      setCupons(c);
      setErro(null);
    } catch (e) {
      setErro(e instanceof ErroDaApi ? e.message : 'Não deu para carregar o painel.');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    if (!sessaoDoParceiro()) {
      router.replace('/parceiro/entrar');
      return;
    }
    void carregar();
  }, [carregar, router]);

  return (
    <>
      <header
        className="flex items-center gap-4 px-6 py-3 text-white"
        style={{ background: 'var(--marca-navy)' }}
      >
        <span className="text-base font-bold">UpDown · Clube de parceiros</span>
        <div className="ml-auto flex items-center gap-3 text-sm">
          <span className="opacity-90">{painel?.parceiro ?? ''}</span>
          <button
            onClick={() => {
              esquecerSessaoDoParceiro();
              router.replace('/parceiro/entrar');
            }}
            className="rounded px-3 py-1.5 text-xs"
            style={{ background: 'rgba(255,255,255,.16)' }}
          >
            Sair
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl p-6">
        <Baixa aoDarBaixa={carregar} />

        {erro && (
          <p
            className="mt-4 rounded p-3 text-sm"
            style={{ background: 'var(--perigo-fundo)', color: 'var(--perigo)' }}
          >
            {erro}
          </p>
        )}

        {carregando && (
          <p className="mt-6 text-sm" style={{ color: 'var(--texto-suave)' }}>
            Carregando…
          </p>
        )}

        {painel && (
          <>
            <section className="mt-8 grid grid-cols-3 gap-4">
              <Numero rotulo="Cupons emitidos" valor={String(painel.emitidos)} />
              <Numero rotulo="Usados na loja" valor={String(painel.resgatados)} />
              <Numero rotulo="Conversão" valor={`${painel.conversao}%`} />
            </section>

            <section className="mt-8">
              <h2 className="text-lg font-bold">Suas ofertas</h2>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr style={{ color: 'var(--texto-suave)' }}>
                      <th className="px-3 py-2 text-left font-semibold">Oferta</th>
                      <th className="px-3 py-2 text-left font-semibold">Desconto</th>
                      <th className="px-3 py-2 text-left font-semibold">Situação</th>
                      <th className="px-3 py-2 text-right font-semibold">Emitidos</th>
                      <th className="px-3 py-2 text-right font-semibold">Usados</th>
                      <th className="px-3 py-2 text-right font-semibold">Conversão</th>
                      <th className="px-3 py-2 text-left font-semibold">Vai até</th>
                    </tr>
                  </thead>
                  <tbody>
                    {painel.ofertas.map((o) => (
                      <tr
                        key={o.id}
                        style={{ background: 'var(--superficie)', borderTop: '1px solid var(--borda)' }}
                      >
                        <td className="px-3 py-2 font-semibold">{o.titulo}</td>
                        <td className="px-3 py-2">{o.selo}</td>
                        <td className="px-3 py-2">{o.status}</td>
                        <td className="px-3 py-2 text-right">
                          {o.emitidos}
                          {o.cotaTotal !== null && (
                            <span style={{ color: 'var(--texto-suave)' }}> / {o.cotaTotal}</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right">{o.resgatados}</td>
                        <td className="px-3 py-2 text-right">{o.conversao}%</td>
                        <td className="px-3 py-2">
                          {new Date(o.terminaEm).toLocaleDateString('pt-BR')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="mt-8">
              <h2 className="text-lg font-bold">Cupons</h2>
              <p className="mt-1 text-sm" style={{ color: 'var(--texto-suave)' }}>
                Primeiro nome e código — é tudo o que o clube compartilha com você.
              </p>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr style={{ color: 'var(--texto-suave)' }}>
                      <th className="px-3 py-2 text-left font-semibold">Código</th>
                      <th className="px-3 py-2 text-left font-semibold">Cliente</th>
                      <th className="px-3 py-2 text-left font-semibold">Oferta</th>
                      <th className="px-3 py-2 text-left font-semibold">Vale até</th>
                      <th className="px-3 py-2 text-left font-semibold">Situação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cupons.map((c) => (
                      <tr
                        key={c.id}
                        style={{ background: 'var(--superficie)', borderTop: '1px solid var(--borda)' }}
                      >
                        <td className="px-3 py-2 font-mono font-bold">{c.codigo}</td>
                        <td className="px-3 py-2">{c.primeiroNome}</td>
                        <td className="px-3 py-2">{c.oferta}</td>
                        <td className="px-3 py-2">
                          {new Date(c.expiraEm).toLocaleDateString('pt-BR')}
                        </td>
                        <td className="px-3 py-2">
                          {c.resgatadoEm ? (
                            <span style={{ color: 'var(--texto-suave)' }}>
                              usado em {new Date(c.resgatadoEm).toLocaleString('pt-BR')}
                            </span>
                          ) : (
                            <span className="font-semibold" style={{ color: 'var(--sucesso)' }}>
                              válido
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                    {cupons.length === 0 && !carregando && (
                      <tr>
                        <td colSpan={5} className="px-3 py-6 text-center" style={{ color: 'var(--texto-suave)' }}>
                          Nenhum cupom resgatado ainda.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>
    </>
  );
}

/**
 * A baixa do cupom.
 *
 * Campo grande e em foco automático: quem usa isto está atrás de um balcão com fila.
 * O código é aceito como for digitado — minúscula, sem hífen, com espaço — porque
 * recusar por formatação gera chamado no suporte, não segurança.
 */
function Baixa({ aoDarBaixa }: { aoDarBaixa: () => Promise<void> }) {
  const [codigo, setCodigo] = useState('');
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string } | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function dar(e: React.FormEvent) {
    e.preventDefault();
    if (!codigo.trim()) return;
    setEnviando(true);
    try {
      const c = await api.darBaixaNoCupom(codigo);
      setResultado({ ok: true, texto: `Cupom de ${c.primeiroNome} liberado — ${c.oferta}.` });
      setCodigo('');
      await aoDarBaixa();
    } catch (erro) {
      setResultado({
        ok: false,
        texto: erro instanceof ErroDaApi ? erro.message : 'Não deu certo. Tente de novo.',
      });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section
      className="rounded-lg p-5"
      style={{ background: 'var(--superficie)', border: '1px solid var(--borda)' }}
    >
      <h1 className="text-xl font-bold">Dar baixa em um cupom</h1>
      <p className="mt-1 text-sm" style={{ color: 'var(--texto-suave)' }}>
        Leia o QR do app do cliente ou digite o código. Tanto faz maiúscula, hífen ou espaço.
      </p>

      <form onSubmit={dar} className="mt-4 flex flex-wrap gap-3">
        <input
          value={codigo}
          onChange={(e) => setCodigo(e.target.value)}
          placeholder="UPD-XXXX-XXXX-XX"
          // Foco automatico de proposito: quem usa isto esta atras de um balcao com
          // fila, e a tela existe para uma coisa so.
          autoFocus
          className="alvo min-w-64 flex-1 rounded border px-4 py-3 font-mono text-lg"
          style={{ borderColor: 'var(--borda)' }}
        />
        <button
          type="submit"
          disabled={enviando}
          className="alvo rounded px-6 py-3 font-semibold text-white disabled:opacity-50"
          style={{ background: 'var(--marca-vivid)' }}
        >
          {enviando ? 'Conferindo…' : 'Dar baixa'}
        </button>
      </form>

      {resultado && (
        <p
          className="mt-3 rounded p-3 text-sm font-semibold"
          style={
            resultado.ok
              ? { background: 'var(--sucesso-fundo)', color: 'var(--sucesso)' }
              : { background: 'var(--perigo-fundo)', color: 'var(--perigo)' }
          }
        >
          {resultado.texto}
        </p>
      )}
    </section>
  );
}

function Numero({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div
      className="rounded-lg p-4"
      style={{ background: 'var(--superficie)', border: '1px solid var(--borda)' }}
    >
      <p
        className="text-[11px] font-semibold uppercase tracking-wide"
        style={{ color: 'var(--texto-suave)' }}
      >
        {rotulo}
      </p>
      <p className="mt-1 text-2xl font-bold">{valor}</p>
    </div>
  );
}
