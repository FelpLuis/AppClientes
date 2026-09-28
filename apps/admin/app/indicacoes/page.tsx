'use client';

import { useCallback, useEffect, useState } from 'react';
import type { IndicacaoNoPainel } from '@updown/contracts';
import { Cabecalho } from '../../componentes/cabecalho';
import { Aviso, Botao, Cartao, ENTRADA, Etiqueta, Titulo, dataCurta, reais } from '../../componentes/painel';
import { api, ErroDaApi } from '../../lib/api';

const FILTROS = [
  { valor: '', rotulo: 'Todas' },
  { valor: 'enviado', rotulo: 'Enviadas' },
  { valor: 'cadastrado', rotulo: 'Cadastradas' },
  { valor: 'convertido', rotulo: 'Convertidas' },
  { valor: 'recusado', rotulo: 'Recusadas' },
  { valor: 'expirado', rotulo: 'Expiradas' },
];

const COR_DA_RECOMPENSA = { pendente: 'neutro', aprovado: 'atencao', creditado: 'ok', negado: 'perigo' } as const;
const ROTULO_DA_RECOMPENSA = {
  pendente: 'recompensa pendente',
  aprovado: 'recompensa a lançar',
  creditado: 'recompensa creditada',
  negado: 'recompensa negada',
} as const;

/**
 * Indique e ganhe (§8). Convertida com recompensa "a lançar" é o que pede ação: o
 * crédito entra no IXC por quem cuida do financeiro, e aqui fica o registro — com a
 * referência do lançamento, para conferir depois.
 */
export default function Indicacoes() {
  const [lista, setLista] = useState<IndicacaoNoPainel[]>([]);
  const [filtro, setFiltro] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [referencia, setReferencia] = useState<Record<string, string>>({});

  const carregar = useCallback(async () => {
    try {
      setLista(await api.indicacoesDoPainel(filtro || undefined));
    } catch (e) {
      setErro(e instanceof ErroDaApi ? e.message : 'Não deu para carregar as indicações.');
    }
  }, [filtro]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function tentar(acao: () => Promise<unknown>, sucesso: string) {
    setErro(null);
    setOk(null);
    try {
      await acao();
      setOk(sucesso);
      await carregar();
    } catch (e) {
      setErro(e instanceof ErroDaApi ? e.message : 'Não deu certo. Tente de novo.');
    }
  }

  const aLancar = lista.filter((i) => i.recompensa === 'aprovado');

  return (
    <>
      <Cabecalho />
      <main id="conteudo" className="mx-auto max-w-5xl p-6">
        <Titulo
          titulo="Indicações"
          descricao="Quem indicou quem, e a recompensa de cada indicação convertida."
        />

        {aLancar.length > 0 && (
          <p className="mt-4 rounded p-3 text-sm" style={{ background: 'var(--atencao-fundo)', color: 'var(--atencao)' }}>
            {aLancar.length} {aLancar.length === 1 ? 'recompensa' : 'recompensas'} a lançar no IXC, somando{' '}
            {reais(aLancar.reduce((s, i) => s + i.recompensaCentavos, 0))}.
          </p>
        )}

        <div className="mt-4 flex flex-wrap gap-2">
          {FILTROS.map((f) => (
            <button key={f.valor} onClick={() => setFiltro(f.valor)}
              className="alvo rounded px-3 py-1.5 text-sm font-semibold"
              style={filtro === f.valor ? { background: 'var(--marca-vivid)', color: '#fff' } : { background: 'var(--superficie-2)' }}>
              {f.rotulo}
            </button>
          ))}
        </div>

        <Aviso texto={erro} />
        <Aviso texto={ok} tipo="ok" />

        <div className="mt-4 grid gap-3">
          {lista.length === 0 && (
            <p className="text-sm" style={{ color: 'var(--texto-suave)' }}>Nenhuma indicação neste filtro.</p>
          )}
          {lista.map((i) => (
            <Cartao key={i.id}>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="mr-auto font-bold">{i.indicador}</h3>
                <Etiqueta texto={i.status} cor={i.status === 'convertido' ? 'ok' : i.status === 'recusado' ? 'perigo' : 'neutro'} />
                <Etiqueta texto={ROTULO_DA_RECOMPENSA[i.recompensa]} cor={COR_DA_RECOMPENSA[i.recompensa]} />
              </div>
              <p className="mt-1 text-xs" style={{ color: 'var(--texto-suave)' }}>
                Código {i.codigo} · indicada em {dataCurta(i.criadaEm)}
                {i.convertidaEm ? ` · convertida em ${dataCurta(i.convertidaEm)}` : ''}
                {i.creditadaEm ? ` · creditada em ${dataCurta(i.creditadaEm)}` : ''}
                {i.recompensaCentavos ? ` · ${reais(i.recompensaCentavos)}` : ''}
              </p>
              {i.motivoDaRecusa && <p className="mt-1 text-sm" style={{ color: 'var(--perigo)' }}>Motivo: {i.motivoDaRecusa}</p>}

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {i.recompensa === 'aprovado' && (
                  <>
                    <input className={`${ENTRADA} max-w-xs`} placeholder="Nº do lançamento no IXC"
                      value={referencia[i.id] ?? ''} onChange={(e) => setReferencia({ ...referencia, [i.id]: e.target.value })} />
                    <Botao desligado={!referencia[i.id]?.trim()} onClick={() =>
                      tentar(() => api.creditarIndicacao(i.id, { referenciaNoIxc: referencia[i.id]!.trim() }), 'Recompensa marcada como creditada.')}>
                      Marcar como creditada
                    </Botao>
                  </>
                )}
                {i.status !== 'recusado' && i.recompensa !== 'creditado' && (
                  <Botao tipo="perigo" onClick={() => {
                    const motivo = window.prompt('Por que recusar? (o cliente vê este motivo)');
                    if (motivo && motivo.trim().length >= 5) {
                      void tentar(() => api.recusarIndicacao(i.id, motivo.trim()), 'Indicação recusada.');
                    }
                  }}>
                    Recusar
                  </Botao>
                )}
                <Botao tipo="perigo" onClick={() => {
                  if (window.confirm('Excluir esta indicação? Ela sai desta lista e do app de quem indicou. A recompensa já lançada continua registrada.')) {
                    void tentar(() => api.excluirIndicacao(i.id), 'Indicação excluída.');
                  }
                }}>
                  Excluir
                </Botao>
              </div>
            </Cartao>
          ))}
        </div>
      </main>
    </>
  );
}
