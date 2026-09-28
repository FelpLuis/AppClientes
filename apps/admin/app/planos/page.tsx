'use client';

import { useCallback, useEffect, useState } from 'react';
import type { PlanoNoPainel } from '@updown/contracts';
import { Cabecalho } from '../../componentes/cabecalho';
import { Aviso, Botao, Campo, Cartao, dataCurta, ENTRADA, Etiqueta, reais, Titulo } from '../../componentes/painel';
import { api, ErroDaApi } from '../../lib/api';

const SITE = 'https://www.updowntelecom.com.br/planos';

/** O que o formulário edita: tudo em texto, como a pessoa digita. */
interface Rascunho {
  nome: string;
  subtitulo: string;
  descida: string;
  subida: string;
  preco: string;
  destaques: string;
  ordem: string;
  ativo: boolean;
}

const VAZIO: Rascunho = {
  nome: '',
  subtitulo: '',
  descida: '',
  subida: '',
  preco: '',
  destaques: 'Wi-Fi 6 de alta performance\n100% fibra óptica\nInstalação rápida\nSuporte especializado todos os dias',
  ordem: '1',
  ativo: true,
};

function doPlano(p: PlanoNoPainel): Rascunho {
  return {
    nome: p.nome,
    subtitulo: p.subtitulo ?? '',
    descida: String(p.descidaMbps),
    subida: String(p.subidaMbps),
    preco: (p.mensalidadeCentavos / 100).toFixed(2).replace('.', ','),
    destaques: p.destaques.join('\n'),
    ordem: String(p.ordem),
    ativo: p.ativo,
  };
}

/** "99,90", "99.90", "R$ 99,90" ou "99" → 9990. `null` quando não dá para ler. */
function centavos(texto: string): number | null {
  const limpo = texto.replace(/[^\d,.]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  if (!limpo) return null;
  const n = Number(limpo);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}

function velocidade(mbps: number): string {
  if (mbps >= 1000 && mbps % 1000 === 0) return `${mbps / 1000} Giga`;
  if (mbps >= 1000) return `${(mbps / 1000).toLocaleString('pt-BR')} Giga`;
  return `${mbps} Mega`;
}

/** Converte o rascunho no corpo da API, ou devolve o erro em português. */
function paraApi(r: Rascunho) {
  const preco = centavos(r.preco);
  const descida = Number(r.descida);
  const subida = Number(r.subida);
  if (r.nome.trim().length < 3) return { erro: 'O nome precisa de pelo menos 3 letras.' } as const;
  if (!Number.isInteger(descida) || descida < 1) return { erro: 'Informe a velocidade de descida em Mega (1 Giga = 1000).' } as const;
  if (!Number.isInteger(subida) || subida < 1) return { erro: 'Informe a velocidade de subida em Mega.' } as const;
  if (preco === null) return { erro: 'Informe a mensalidade, por exemplo 99,90.' } as const;
  return {
    dados: {
      nome: r.nome.trim(),
      subtitulo: r.subtitulo.trim() || null,
      descidaMbps: descida,
      subidaMbps: subida,
      mensalidadeCentavos: preco,
      destaques: r.destaques.split('\n').map((d) => d.trim()).filter(Boolean),
      ordem: Math.min(999, Math.max(1, Number(r.ordem) || 1)),
      ativo: r.ativo,
    },
  } as const;
}

/**
 * Planos e preços da vitrine do app.
 *
 * O que está aqui é o que o assinante vê em "Planos e serviços" — nome, velocidade,
 * preço e as frases com check. Mudou o preço no site, muda aqui também: o app não lê
 * o site. Toda mudança fica no registro de auditoria com o antes e o depois.
 */
export default function Planos() {
  const [planos, setPlanos] = useState<PlanoNoPainel[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [novo, setNovo] = useState<Rascunho>(VAZIO);
  const [editando, setEditando] = useState<{ id: string; r: Rascunho } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    try {
      setPlanos(await api.planos());
    } catch (e) {
      setErro(e instanceof ErroDaApi ? e.message : 'Não deu para carregar os planos.');
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function tentar(acao: () => Promise<unknown>, sucesso: string): Promise<boolean> {
    setErro(null);
    setOk(null);
    setOcupado(true);
    try {
      await acao();
      setOk(sucesso);
      await carregar();
      return true;
    } catch (e) {
      setErro(e instanceof ErroDaApi ? e.message : 'Não deu certo. Tente de novo.');
      return false;
    } finally {
      setOcupado(false);
    }
  }

  async function criar() {
    const r = paraApi(novo);
    if ('erro' in r) return setErro(r.erro ?? null);
    if (await tentar(() => api.criarPlano(r.dados), `Plano "${r.dados.nome}" cadastrado.`)) setNovo(VAZIO);
  }

  async function salvar() {
    if (!editando) return;
    const r = paraApi(editando.r);
    if ('erro' in r) return setErro(r.erro ?? null);
    if (await tentar(() => api.editarPlano(editando.id, r.dados), `Plano "${r.dados.nome}" atualizado. O app já mostra a mudança.`)) {
      setEditando(null);
    }
  }

  return (
    <>
      <Cabecalho />
      <main id="conteudo" className="mx-auto max-w-5xl p-6">
        <Titulo
          titulo="Planos e preços"
          descricao="O que o assinante vê em “Planos e serviços” no app. Mantenha igual ao site."
        />
        <p className="mt-2 text-sm" style={{ color: 'var(--texto-suave)' }}>
          Conferir com o site:{' '}
          <a href={SITE} target="_blank" rel="noopener noreferrer" className="underline">
            updowntelecom.com.br/planos
          </a>
        </p>

        <div className="mt-6">
          <Cartao destaque>
            <h2 className="font-bold">Novo plano</h2>
            <Formulario r={novo} mudar={setNovo} />
            <div className="mt-3">
              <Botao onClick={criar} desligado={ocupado || novo.nome.trim().length < 3}>
                Cadastrar plano
              </Botao>
            </div>
          </Cartao>
        </div>

        <Aviso texto={erro} />
        <Aviso texto={ok} tipo="ok" />

        <div className="mt-6 grid gap-3">
          {planos.length === 0 && (
            <p className="text-sm" style={{ color: 'var(--texto-suave)' }}>Nenhum plano cadastrado ainda.</p>
          )}
          {planos.map((p: PlanoNoPainel) =>
            editando && editando.id === p.id ? (
              <Cartao key={p.id} destaque>
                <h3 className="font-bold">Editando {p.nome}</h3>
                <Formulario r={editando.r} mudar={(r) => setEditando({ id: p.id, r })} />
                <div className="mt-3 flex flex-wrap gap-2">
                  <Botao onClick={salvar} desligado={ocupado}>Salvar</Botao>
                  <Botao tipo="secundario" onClick={() => setEditando(null)}>Cancelar</Botao>
                </div>
              </Cartao>
            ) : (
              <Cartao key={p.id}>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="mr-auto font-bold">{p.nome}</h3>
                  {p.ativo ? <Etiqueta texto="Na vitrine" cor="ok" /> : <Etiqueta texto="Fora da vitrine" cor="atencao" />}
                </div>
                {p.subtitulo && <p className="mt-1 text-sm">{p.subtitulo}</p>}
                <p className="mt-2 text-lg font-bold">
                  {reais(p.mensalidadeCentavos)}
                  <span className="text-sm font-normal" style={{ color: 'var(--texto-suave)' }}> /mês</span>
                </p>
                <p className="text-sm" style={{ color: 'var(--texto-suave)' }}>
                  {velocidade(p.descidaMbps)} de descida · {velocidade(p.subidaMbps)} de subida
                </p>
                {p.destaques.length > 0 && (
                  <ul className="mt-2 text-sm">
                    {p.destaques.map((d) => <li key={d}>✓ {d}</li>)}
                  </ul>
                )}
                <p className="mt-2 text-xs" style={{ color: 'var(--texto-suave)' }}>
                  Ordem {p.ordem} · {p.contratos} contrato{p.contratos === 1 ? '' : 's'} · atualizado {dataCurta(p.atualizadoEm)}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Botao onClick={() => { setErro(null); setOk(null); setEditando({ id: p.id, r: doPlano(p) }); }}>
                    Editar
                  </Botao>
                  <Botao
                    tipo="secundario"
                    desligado={ocupado}
                    onClick={() =>
                      void tentar(
                        () => api.editarPlano(p.id, { ativo: !p.ativo }),
                        p.ativo ? `"${p.nome}" saiu da vitrine do app.` : `"${p.nome}" voltou para a vitrine do app.`,
                      )
                    }
                  >
                    {p.ativo ? 'Tirar da vitrine' : 'Voltar para a vitrine'}
                  </Botao>
                  <Botao
                    tipo="perigo"
                    desligado={ocupado}
                    onClick={() => {
                      const aviso = p.contratos > 0
                        ? ` ${p.contratos} contrato(s) usam este plano e continuam como estão.`
                        : '';
                      if (window.confirm(`Excluir "${p.nome}"? Ele sai do app e desta lista.${aviso}`)) {
                        void tentar(() => api.excluirPlano(p.id), 'Plano excluído.');
                      }
                    }}
                  >
                    Excluir
                  </Botao>
                </div>
              </Cartao>
            ),
          )}
        </div>
      </main>
    </>
  );
}

function Formulario({ r, mudar }: { r: Rascunho; mudar: (r: Rascunho) => void }) {
  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <Campo rotulo="Nome" dica="Como no site: Plano Plus, Plano Prime…">
        <input className={ENTRADA} value={r.nome} maxLength={60}
          onChange={(e) => mudar({ ...r, nome: e.target.value })} />
      </Campo>
      <Campo rotulo="Mensalidade (R$)" dica="Ex.: 99,90">
        <input className={ENTRADA} inputMode="decimal" value={r.preco} placeholder="99,90"
          onChange={(e) => mudar({ ...r, preco: e.target.value })} />
      </Campo>
      <Campo rotulo="Descida (Mega)" dica="1 Giga = 1000">
        <input type="number" min={1} className={ENTRADA} value={r.descida}
          onChange={(e) => mudar({ ...r, descida: e.target.value })} />
      </Campo>
      <Campo rotulo="Subida (Mega)">
        <input type="number" min={1} className={ENTRADA} value={r.subida}
          onChange={(e) => mudar({ ...r, subida: e.target.value })} />
      </Campo>
      <Campo rotulo="Subtítulo" dica="Opcional. Ex.: Wi-Fi na casa toda com 3 roteadores">
        <input className={ENTRADA} value={r.subtitulo} maxLength={120}
          onChange={(e) => mudar({ ...r, subtitulo: e.target.value })} />
      </Campo>
      <Campo rotulo="Ordem na vitrine" dica="Menor aparece primeiro.">
        <input type="number" min={1} max={999} className={ENTRADA} value={r.ordem}
          onChange={(e) => mudar({ ...r, ordem: e.target.value })} />
      </Campo>
      <Campo rotulo="Benefícios" dica="Um por linha, até 8. Aparecem com um ✓ no cartão do app.">
        <textarea className={ENTRADA} rows={4} value={r.destaques}
          onChange={(e) => mudar({ ...r, destaques: e.target.value })} />
      </Campo>
      <label className="flex items-center gap-2 self-start pt-6 text-sm">
        <input type="checkbox" checked={r.ativo} onChange={(e) => mudar({ ...r, ativo: e.target.checked })} />
        Mostrar na vitrine do app
      </label>
    </div>
  );
}
