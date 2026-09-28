'use client';

import { useCallback, useEffect, useState } from 'react';
import type { OfertaNoPainel, ParceiroNoPainel } from '@updown/contracts';
import { Cabecalho } from '../../componentes/cabecalho';
import {
  Aviso,
  Botao,
  Campo,
  Cartao,
  ENTRADA,
  Etiqueta,
  Titulo,
  dataCurta,
  paraIso,
  reais,
} from '../../componentes/painel';
import { api, ErroDaApi } from '../../lib/api';

type Aba = 'ofertas' | 'parceiros';

const COR_DA_OFERTA = { publicada: 'ok', rascunho: 'atencao', pausada: 'neutro', encerrada: 'perigo' } as const;
const COR_DO_PARCEIRO = { ativo: 'ok', pendente: 'atencao', suspenso: 'neutro', encerrado: 'perigo' } as const;

function descricaoDoDesconto(o: OfertaNoPainel): string {
  if (o.tipoDeDesconto === 'percentual') return `${o.valorDoDesconto}% de desconto`;
  if (o.tipoDeDesconto === 'reais') return `${reais(o.valorDoDesconto)} de desconto`;
  return 'Brinde';
}

/**
 * Clube de benefícios (§10): os comércios parceiros e os descontos que o assinante
 * resgata no app. Oferta nasce rascunho e só aparece no app depois de publicada —
 * e parceiro suspenso tira as ofertas dele do ar junto.
 */
export default function Clube() {
  const [aba, setAba] = useState<Aba>('ofertas');
  const [parceiros, setParceiros] = useState<ParceiroNoPainel[]>([]);
  const [ofertas, setOfertas] = useState<OfertaNoPainel[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      const [p, o] = await Promise.all([api.parceiros(), api.ofertas()]);
      setParceiros(p);
      setOfertas(o);
    } catch (e) {
      setErro(e instanceof ErroDaApi ? e.message : 'Não deu para carregar o clube.');
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function tentar(acao: () => Promise<unknown>, sucesso: string): Promise<boolean> {
    setErro(null);
    setOk(null);
    try {
      await acao();
      setOk(sucesso);
      await carregar();
      return true;
    } catch (e) {
      setErro(e instanceof ErroDaApi ? e.message : 'Não deu certo. Tente de novo.');
      return false;
    }
  }

  return (
    <>
      <Cabecalho />
      <main id="conteudo" className="mx-auto max-w-6xl p-6">
        <Titulo
          titulo="Clube e descontos"
          descricao="Comércios parceiros e os descontos que o assinante resgata no app."
        />
        <div className="mt-4 flex gap-2">
          {(['ofertas', 'parceiros'] as const).map((a) => (
            <button key={a} onClick={() => setAba(a)}
              className="alvo rounded px-4 py-2 text-sm font-semibold"
              style={aba === a ? { background: 'var(--marca-vivid)', color: '#fff' } : { background: 'var(--superficie-2)' }}>
              {a === 'ofertas' ? `Ofertas (${ofertas.length})` : `Parceiros (${parceiros.length})`}
            </button>
          ))}
        </div>

        <Aviso texto={erro} />
        <Aviso texto={ok} tipo="ok" />

        {aba === 'ofertas' ? (
          <Ofertas ofertas={ofertas} parceiros={parceiros} tentar={tentar} />
        ) : (
          <Parceiros parceiros={parceiros} tentar={tentar} />
        )}
      </main>
    </>
  );
}

type Tentar = (acao: () => Promise<unknown>, sucesso: string) => Promise<boolean>;

function Ofertas({ ofertas, parceiros, tentar }: { ofertas: OfertaNoPainel[]; parceiros: ParceiroNoPainel[]; tentar: Tentar }) {
  const ativos = parceiros.filter((p) => p.status === 'ativo');
  const vazio = {
    parceiroId: '',
    titulo: '',
    regrasMd: '',
    tipoDeDesconto: 'percentual' as OfertaNoPainel['tipoDeDesconto'],
    valor: '10',
    limiteTotal: '',
    limitePorCliente: '1',
    comecaEm: '',
    terminaEm: '',
  };
  const [nova, setNova] = useState(vazio);

  async function criar() {
    // Reais: o campo aceita "15,90" e a API recebe centavos.
    const valor =
      nova.tipoDeDesconto === 'reais'
        ? Math.round(Number(nova.valor.replace(',', '.')) * 100)
        : nova.tipoDeDesconto === 'brinde'
          ? 0
          : Number(nova.valor);
    const criou = await tentar(
      () =>
        api.criarOferta({
          parceiroId: nova.parceiroId,
          titulo: nova.titulo,
          regrasMd: nova.regrasMd,
          tipoDeDesconto: nova.tipoDeDesconto,
          valorDoDesconto: valor,
          limiteTotal: nova.limiteTotal ? Number(nova.limiteTotal) : null,
          limitePorCliente: Number(nova.limitePorCliente) || 1,
          comecaEm: paraIso(nova.comecaEm),
          terminaEm: paraIso(nova.terminaEm),
        }),
      'Oferta criada como rascunho. Confira e publique.',
    );
    if (criou) setNova(vazio);
  }

  const pronta = nova.parceiroId && nova.titulo.trim().length >= 3 && nova.regrasMd.trim().length >= 5 && nova.comecaEm && nova.terminaEm;

  return (
    <div className="mt-6 grid gap-4">
      <Cartao destaque>
        <h2 className="font-bold">Nova oferta</h2>
        {ativos.length === 0 ? (
          <p className="mt-2 text-sm" style={{ color: 'var(--texto-suave)' }}>
            Cadastre um parceiro ativo na aba Parceiros antes de criar oferta.
          </p>
        ) : (
          <>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <Campo rotulo="Parceiro">
                <select className={ENTRADA} value={nova.parceiroId} onChange={(e) => setNova({ ...nova, parceiroId: e.target.value })}>
                  <option value="">Escolha…</option>
                  {ativos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                </select>
              </Campo>
              <Campo rotulo="Título" dica='Ex.: "15% no rodízio de terça"'>
                <input className={ENTRADA} maxLength={120} value={nova.titulo} onChange={(e) => setNova({ ...nova, titulo: e.target.value })} />
              </Campo>
              <Campo rotulo="Tipo de desconto">
                <select className={ENTRADA} value={nova.tipoDeDesconto}
                  onChange={(e) => setNova({ ...nova, tipoDeDesconto: e.target.value as OfertaNoPainel['tipoDeDesconto'] })}>
                  <option value="percentual">Percentual (%)</option>
                  <option value="reais">Valor em reais (R$)</option>
                  <option value="brinde">Brinde</option>
                </select>
              </Campo>
              {nova.tipoDeDesconto !== 'brinde' && (
                <Campo rotulo={nova.tipoDeDesconto === 'percentual' ? 'Percentual (1 a 100)' : 'Valor (R$)'}>
                  <input className={ENTRADA} inputMode="decimal" value={nova.valor} onChange={(e) => setNova({ ...nova, valor: e.target.value })} />
                </Campo>
              )}
              <Campo rotulo="Começa em">
                <input type="datetime-local" className={ENTRADA} value={nova.comecaEm} onChange={(e) => setNova({ ...nova, comecaEm: e.target.value })} />
              </Campo>
              <Campo rotulo="Termina em">
                <input type="datetime-local" className={ENTRADA} value={nova.terminaEm} onChange={(e) => setNova({ ...nova, terminaEm: e.target.value })} />
              </Campo>
              <Campo rotulo="Limite total de cupons" dica="Em branco = sem limite.">
                <input type="number" min={1} className={ENTRADA} value={nova.limiteTotal} onChange={(e) => setNova({ ...nova, limiteTotal: e.target.value })} />
              </Campo>
              <Campo rotulo="Cupons por cliente">
                <input type="number" min={1} max={100} className={ENTRADA} value={nova.limitePorCliente} onChange={(e) => setNova({ ...nova, limitePorCliente: e.target.value })} />
              </Campo>
            </div>
            <div className="mt-3">
              <Campo rotulo="Regras" dica="O que o cliente precisa saber: dias, horários, o que não vale.">
                <textarea className={ENTRADA} rows={3} value={nova.regrasMd} onChange={(e) => setNova({ ...nova, regrasMd: e.target.value })} />
              </Campo>
            </div>
            <div className="mt-3"><Botao onClick={criar} desligado={!pronta}>Criar oferta</Botao></div>
          </>
        )}
      </Cartao>

      {ofertas.map((o) => (
        <Cartao key={o.id}>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="mr-auto font-bold">{o.titulo}</h3>
            <Etiqueta texto={o.status} cor={COR_DA_OFERTA[o.status]} />
          </div>
          <p className="mt-1 text-sm">
            <strong>{o.parceiro}</strong> · {descricaoDoDesconto(o)}
          </p>
          <p className="mt-1 text-xs" style={{ color: 'var(--texto-suave)' }}>
            De {dataCurta(o.comecaEm)} a {dataCurta(o.terminaEm)} · {o.emitidos} cupons emitidos · {o.usados} usados
            {o.limiteTotal ? ` · limite ${o.limiteTotal}` : ''} · {o.limitePorCliente} por cliente
          </p>
          <p className="mt-2 whitespace-pre-line text-sm" style={{ color: 'var(--texto-suave)' }}>{o.regrasMd}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {o.status !== 'publicada' && o.status !== 'encerrada' && (
              <Botao onClick={() => tentar(() => api.editarOferta(o.id, { status: 'publicada' }), 'Oferta publicada no app.')}>
                Publicar
              </Botao>
            )}
            {o.status === 'publicada' && (
              <Botao tipo="secundario" onClick={() => tentar(() => api.editarOferta(o.id, { status: 'pausada' }), 'Oferta pausada.')}>
                Pausar
              </Botao>
            )}
            {o.status !== 'encerrada' && (
              <Botao tipo="perigo" onClick={() => {
                if (window.confirm('Encerrar esta oferta? Cupons já emitidos continuam valendo até o vencimento.')) {
                  void tentar(() => api.editarOferta(o.id, { status: 'encerrada' }), 'Oferta encerrada.');
                }
              }}>
                Encerrar
              </Botao>
            )}
            <Botao tipo="perigo" onClick={() => {
              if (window.confirm(`Excluir a oferta "${o.titulo}"? Ela sai do app e desta lista. Cupons já emitidos continuam valendo até o vencimento.`)) {
                void tentar(() => api.excluirOferta(o.id), 'Oferta excluída.');
              }
            }}>
              Excluir
            </Botao>
          </div>
        </Cartao>
      ))}
    </div>
  );
}

function Parceiros({ parceiros, tentar }: { parceiros: ParceiroNoPainel[]; tentar: Tentar }) {
  const vazio = { nome: '', cnpj: '', categoria: '', site: '' };
  const [novo, setNovo] = useState(vazio);
  const [acesso, setAcesso] = useState<Record<string, { nome: string; email: string; senha: string }>>({});

  async function criar() {
    const criou = await tentar(
      () =>
        api.criarParceiro({
          nome: novo.nome,
          cnpj: novo.cnpj.replace(/\D/g, ''),
          categoria: novo.categoria,
          site: novo.site || null,
        }),
      'Parceiro cadastrado. Crie o acesso ao painel do parceiro abaixo.',
    );
    if (criou) setNovo(vazio);
  }

  return (
    <div className="mt-6 grid gap-4">
      <Cartao destaque>
        <h2 className="font-bold">Novo parceiro</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Campo rotulo="Nome do comércio">
            <input className={ENTRADA} maxLength={120} value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} />
          </Campo>
          <Campo rotulo="CNPJ" dica="Guardado cifrado; o painel só mostra mascarado.">
            <input className={ENTRADA} inputMode="numeric" value={novo.cnpj} onChange={(e) => setNovo({ ...novo, cnpj: e.target.value })} />
          </Campo>
          <Campo rotulo="Categoria" dica='Ex.: "Restaurante", "Farmácia", "Academia"'>
            <input className={ENTRADA} maxLength={40} value={novo.categoria} onChange={(e) => setNovo({ ...novo, categoria: e.target.value })} />
          </Campo>
          <Campo rotulo="Site" dica="Opcional, com https://">
            <input className={ENTRADA} value={novo.site} onChange={(e) => setNovo({ ...novo, site: e.target.value })} />
          </Campo>
        </div>
        <div className="mt-3">
          <Botao onClick={criar} desligado={novo.nome.trim().length < 2 || novo.cnpj.replace(/\D/g, '').length !== 14 || novo.categoria.trim().length < 2}>
            Cadastrar parceiro
          </Botao>
        </div>
      </Cartao>

      {parceiros.map((p) => {
        const a = acesso[p.id] ?? { nome: '', email: '', senha: '' };
        return (
          <Cartao key={p.id}>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="mr-auto font-bold">{p.nome}</h3>
              <Etiqueta texto={p.status} cor={COR_DO_PARCEIRO[p.status]} />
            </div>
            <p className="mt-1 text-xs" style={{ color: 'var(--texto-suave)' }}>
              {p.categoria} · CNPJ {p.cnpjMascarado} · {p.ofertasPublicadas} ofertas no ar {p.site ? `· ${p.site}` : ''}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {p.status !== 'ativo' ? (
                <Botao onClick={() => tentar(() => api.editarParceiro(p.id, { status: 'ativo' }), 'Parceiro ativado.')}>Ativar</Botao>
              ) : (
                <Botao tipo="secundario" onClick={() => {
                  if (window.confirm(`Suspender ${p.nome}? As ofertas publicadas dele saem do app.`)) {
                    void tentar(() => api.editarParceiro(p.id, { status: 'suspenso' }), 'Parceiro suspenso e ofertas pausadas.');
                  }
                }}>
                  Suspender
                </Botao>
              )}
              <Botao tipo="perigo" onClick={() => {
                if (window.confirm(`Excluir ${p.nome}? As ofertas e os acessos ao painel dele são excluídos junto, e quem estiver no painel é desconectado. Cupons já emitidos continuam valendo.`)) {
                  void tentar(() => api.excluirParceiro(p.id), 'Parceiro excluído, com as ofertas e os acessos dele.');
                }
              }}>
                Excluir
              </Botao>
            </div>

            <div className="mt-4">
              <p className="text-sm font-semibold">Acesso ao painel do parceiro</p>
              <p className="text-xs" style={{ color: 'var(--texto-suave)' }}>
                Quem entra em /parceiro/entrar para dar baixa nos cupons no balcão.
              </p>
              {p.usuarios.length > 0 && (
                <ul className="mt-2 grid gap-1 text-sm">
                  {p.usuarios.map((u) => (
                    <li key={u.id} className="flex flex-wrap items-center gap-2">
                      <span className="mr-auto">{u.nome} · {u.email}</span>
                      {u.ativo ? <Etiqueta texto="ativo" cor="ok" /> : <Etiqueta texto="bloqueado" cor="neutro" />}
                      <button className="text-xs underline" onClick={() =>
                        tentar(() => api.alternarUsuarioDoParceiro(u.id, !u.ativo), u.ativo ? 'Acesso bloqueado.' : 'Acesso liberado.')}>
                        {u.ativo ? 'Bloquear' : 'Liberar'}
                      </button>
                      <button className="text-xs underline" style={{ color: 'var(--perigo)' }} onClick={() => {
                        if (window.confirm(`Excluir o acesso de ${u.email}? A sessão aberta cai agora.`)) {
                          void tentar(() => api.excluirUsuarioDoParceiro(u.id), 'Acesso excluído.');
                        }
                      }}>
                        Excluir
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-2 grid gap-2 sm:grid-cols-4">
                <input className={ENTRADA} placeholder="Nome" value={a.nome} onChange={(e) => setAcesso({ ...acesso, [p.id]: { ...a, nome: e.target.value } })} />
                <input className={ENTRADA} placeholder="E-mail" type="email" value={a.email} onChange={(e) => setAcesso({ ...acesso, [p.id]: { ...a, email: e.target.value } })} />
                <input className={ENTRADA} placeholder="Senha (mín. 10)" type="password" value={a.senha} onChange={(e) => setAcesso({ ...acesso, [p.id]: { ...a, senha: e.target.value } })} />
                <Botao tipo="secundario" desligado={!a.nome || !a.email || a.senha.length < 10} onClick={async () => {
                  const criou = await tentar(() => api.criarUsuarioDoParceiro(p.id, a), `Acesso criado para ${a.email}.`);
                  if (criou) setAcesso({ ...acesso, [p.id]: { nome: '', email: '', senha: '' } });
                }}>
                  Criar acesso
                </Botao>
              </div>
            </div>
          </Cartao>
        );
      })}
    </div>
  );
}
