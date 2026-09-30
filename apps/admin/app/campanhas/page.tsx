'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AcaoDaCampanha,
  CampanhaNoPainel,
  SituacaoDaCampanha,
  TipoDeCampanha,
} from '@updown/contracts';
import { Cabecalho } from '../../componentes/cabecalho';
import { Icone, type NomeDoIcone } from '../../componentes/icones';
import {
  Aviso,
  Botao,
  Campo,
  ENTRADA,
  Etiqueta,
  Vazio,
  dataCurta,
  paraIso,
  paraLocal,
} from '../../componentes/painel';
import { api, ErroDaApi } from '../../lib/api';

/** Proporção do cartão no app. A arte fora dela é cortada nas bordas (`cover`). */
const PROPORCAO = 16 / 9;
const TAMANHO_SUGERIDO = '1280 × 720 px';
const LIMITE_BYTES = 5 * 1024 * 1024;

const TIPOS: {
  valor: TipoDeCampanha;
  rotulo: string;
  descricao: string;
  icone: NomeDoIcone;
  cor: 'roxo' | 'info' | 'atencao';
}[] = [
  { valor: 'sorteio', rotulo: 'Sorteio', descricao: 'Sorteio em andamento', icone: 'sorteio', cor: 'roxo' },
  { valor: 'marketing', rotulo: 'Marketing', descricao: 'Promoção, plano, parceiro', icone: 'campanha', cor: 'info' },
  { valor: 'manutencao', rotulo: 'Manutenção', descricao: 'Aviso de parada na rede', icone: 'ferramenta', cor: 'atencao' },
];

const ACOES: { valor: AcaoDaCampanha; rotulo: string }[] = [
  { valor: 'nenhuma', rotulo: 'Só mostrar a imagem' },
  { valor: 'sorteio', rotulo: 'Abrir a tela do sorteio' },
  { valor: 'clube', rotulo: 'Abrir o Clube de descontos' },
  { valor: 'link', rotulo: 'Abrir um link (navegador)' },
];

const SITUACAO: Record<SituacaoDaCampanha, { rotulo: string; cor: 'ok' | 'info' | 'neutro' | 'atencao' }> = {
  no_ar: { rotulo: 'No ar', cor: 'ok' },
  agendada: { rotulo: 'Agendada', cor: 'info' },
  rascunho: { rotulo: 'Rascunho', cor: 'neutro' },
  encerrada: { rotulo: 'Encerrada', cor: 'atencao' },
};

const tipoDe = (t: TipoDeCampanha) => TIPOS.find((x) => x.valor === t)!;

/** PUT direto no armazenamento, com progresso — `fetch` não informa progresso de envio. */
function enviarComProgresso(url: string, arquivo: File, aoAvancar: (pct: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Type', arquivo.type);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) aoAvancar(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`HTTP ${xhr.status}`));
    xhr.onerror = () => reject(new Error('rede'));
    xhr.send(arquivo);
  });
}

/** Largura e altura da imagem, lidas no navegador antes de subir. */
function dimensoes(arquivo: File): Promise<{ largura: number; altura: number } | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(arquivo);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ largura: img.naturalWidth, altura: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

interface Rascunho {
  id: string | null;
  tipo: TipoDeCampanha;
  titulo: string;
  subtitulo: string;
  acao: AcaoDaCampanha;
  link: string;
  comecaEm: string;
  terminaEm: string;
  imagemAtual: string | null;
  publicada: boolean;
}

function rascunhoVazio(tipo: TipoDeCampanha = 'marketing'): Rascunho {
  return {
    id: null,
    tipo,
    titulo: '',
    subtitulo: '',
    acao: tipo === 'sorteio' ? 'sorteio' : 'nenhuma',
    link: '',
    comecaEm: paraLocal(new Date().toISOString()),
    terminaEm: '',
    imagemAtual: null,
    publicada: false,
  };
}

function rascunhoDe(c: CampanhaNoPainel): Rascunho {
  return {
    id: c.id,
    tipo: c.tipo,
    titulo: c.titulo,
    subtitulo: c.subtitulo ?? '',
    acao: c.acao,
    link: c.link ?? '',
    comecaEm: paraLocal(c.comecaEm),
    terminaEm: paraLocal(c.terminaEm),
    imagemAtual: c.imagemUrl,
    publicada: c.publicada,
  };
}

/**
 * Campanhas da home do app.
 *
 * O cartão "Campanhas ativas" do app mostra, em carrossel, o que estiver publicado
 * aqui e dentro do período: sorteio em andamento, marketing e aviso de manutenção.
 * Cada campanha é uma imagem pronta; o título vira o texto do leitor de tela.
 *
 * A imagem sobe do navegador direto para o armazenamento (URL assinada). Publicar
 * sem imagem a API recusa — seria um cartão vazio na home de todo mundo.
 */
export default function Campanhas() {
  const [campanhas, setCampanhas] = useState<CampanhaNoPainel[] | null>(null);
  const [filtro, setFiltro] = useState<TipoDeCampanha | 'todas'>('todas');
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [editando, setEditando] = useState<Rascunho | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      setCampanhas(await api.campanhas());
    } catch (e) {
      setErro(e instanceof ErroDaApi ? e.message : 'Não deu para carregar as campanhas.');
      setCampanhas([]);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function tentar(id: string, acao: () => Promise<unknown>, sucesso: string) {
    setErro(null);
    setOk(null);
    setOcupado(id);
    try {
      await acao();
      setOk(sucesso);
      await carregar();
    } catch (e) {
      setErro(e instanceof ErroDaApi ? e.message : 'Não deu certo. Tente de novo.');
    } finally {
      setOcupado(null);
    }
  }

  /** Troca a campanha de lugar com a vizinha e renumera a lista inteira de 1 em diante. */
  async function mover(c: CampanhaNoPainel, direcao: -1 | 1) {
    if (!campanhas) return;
    const lista = [...campanhas];
    const i = lista.findIndex((x) => x.id === c.id);
    const j = i + direcao;
    if (j < 0 || j >= lista.length) return;
    [lista[i], lista[j]] = [lista[j]!, lista[i]!];
    const mudancas = lista
      .map((x, k) => ({ id: x.id, ordem: k + 1, antes: x.ordem }))
      .filter((x) => x.ordem !== x.antes);
    await tentar(
      c.id,
      () => Promise.all(mudancas.map((m) => api.editarCampanha(m.id, { ordem: m.ordem }))),
      'Ordem do carrossel atualizada.',
    );
  }

  const visiveis = useMemo(
    () => (campanhas ?? []).filter((c) => filtro === 'todas' || c.tipo === filtro),
    [campanhas, filtro],
  );
  const noAr = (campanhas ?? []).filter((c) => c.situacao === 'no_ar');
  const contagem = (s: SituacaoDaCampanha) => (campanhas ?? []).filter((c) => c.situacao === s).length;

  return (
    <>
      <Cabecalho />
      <main id="conteudo" className="mx-auto max-w-7xl p-6 lg:p-8">
        <div className="flex flex-wrap items-end gap-4">
          <div className="mr-auto">
            <span className="kicker">App do assinante · Home</span>
            <h1 className="mt-1 text-2xl font-bold">Campanhas ativas</h1>
            <p className="mt-1 max-w-2xl text-sm" style={{ color: 'var(--texto-suave)' }}>
              O que você publicar aqui aparece no cartão <strong>Campanhas ativas</strong>, na
              home do app, em carrossel. Suba a arte pronta — sorteio, promoção ou aviso de
              manutenção — e escolha até quando ela fica no ar.
            </p>
          </div>
          <Botao onClick={() => setEditando(rascunhoVazio())}>
            <Icone nome="mais" tamanho={16} />
            Nova campanha
          </Botao>
        </div>

        <div className="mt-6 grid gap-4 lg:grid-cols-[1fr_320px]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <button className="chip" aria-pressed={filtro === 'todas'} onClick={() => setFiltro('todas')}>
                Todas <span className="opacity-60">{campanhas?.length ?? 0}</span>
              </button>
              {TIPOS.map((t) => (
                <button
                  key={t.valor}
                  className="chip"
                  aria-pressed={filtro === t.valor}
                  onClick={() => setFiltro(t.valor)}
                >
                  <Icone nome={t.icone} tamanho={14} />
                  {t.rotulo}
                  <span className="opacity-60">
                    {(campanhas ?? []).filter((c) => c.tipo === t.valor).length}
                  </span>
                </button>
              ))}
              <span className="ml-auto flex gap-2 text-xs">
                <Etiqueta texto={`${contagem('no_ar')} no ar`} cor="ok" />
                <Etiqueta texto={`${contagem('agendada')} agendadas`} cor="info" />
                <Etiqueta texto={`${contagem('rascunho')} rascunhos`} cor="neutro" />
              </span>
            </div>

            <Aviso texto={erro} />
            <Aviso texto={ok} tipo="ok" />

            {campanhas === null ? (
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {[0, 1, 2, 3].map((k) => (
                  <div key={k} className="cartao overflow-hidden">
                    <div className="esqueleto aspect-video rounded-none" />
                    <div className="space-y-2 p-4">
                      <div className="esqueleto h-4 w-2/3" />
                      <div className="esqueleto h-3 w-1/3" />
                    </div>
                  </div>
                ))}
              </div>
            ) : visiveis.length === 0 ? (
              <div className="mt-4">
                <Vazio
                  titulo={filtro === 'todas' ? 'Nenhuma campanha ainda' : 'Nada neste filtro'}
                  texto="Crie a primeira: escolha o tipo, arraste a imagem e publique. Ela aparece na home do app na hora."
                  acao={
                    <Botao onClick={() => setEditando(rascunhoVazio(filtro === 'todas' ? 'marketing' : filtro))}>
                      <Icone nome="mais" tamanho={16} />
                      Nova campanha
                    </Botao>
                  }
                />
              </div>
            ) : (
              <ul className="mt-4 grid gap-4 sm:grid-cols-2">
                {visiveis.map((c) => {
                  const t = tipoDe(c.tipo);
                  const s = SITUACAO[c.situacao];
                  const indice = (campanhas ?? []).findIndex((x) => x.id === c.id);
                  return (
                    <li key={c.id} className="cartao cartao-interativo flex flex-col overflow-hidden">
                      <button
                        className="group relative block aspect-video w-full overflow-hidden text-left"
                        style={{ background: 'var(--surface-2)' }}
                        onClick={() => setEditando(rascunhoDe(c))}
                        aria-label={`Editar ${c.titulo}`}
                      >
                        {c.imagemUrl ? (
                          <img
                            src={c.imagemUrl}
                            alt={c.titulo}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                        ) : (
                          <span
                            className="flex h-full w-full flex-col items-center justify-center gap-2 text-sm"
                            style={{ color: 'var(--texto-suave)' }}
                          >
                            <Icone nome="imagem" tamanho={28} />
                            Sem imagem — toque para enviar
                          </span>
                        )}
                        <span className="absolute left-3 top-3 flex gap-1.5">
                          <span className={`pilula pilula-${t.cor}`} style={{ backdropFilter: 'blur(6px)' }}>
                            <Icone nome={t.icone} tamanho={12} />
                            {t.rotulo}
                          </span>
                        </span>
                        <span className="absolute right-3 top-3">
                          <span className={`pilula pilula-${s.cor}`} style={{ backdropFilter: 'blur(6px)' }}>
                            {c.situacao === 'no_ar' && <span className="ponto ponto-vivo" />}
                            {s.rotulo}
                          </span>
                        </span>
                      </button>

                      <div className="flex flex-1 flex-col p-4">
                        <div className="font-semibold leading-snug">{c.titulo}</div>
                        {c.subtitulo && (
                          <div className="mt-0.5 line-clamp-2 text-xs" style={{ color: 'var(--texto-suave)' }}>
                            {c.subtitulo}
                          </div>
                        )}
                        <div className="mt-2 flex items-center gap-1.5 text-xs" style={{ color: 'var(--texto-suave)' }}>
                          <Icone nome="relogio" tamanho={13} />
                          {dataCurta(c.comecaEm)} → {c.terminaEm ? dataCurta(c.terminaEm) : 'sem data para sair'}
                        </div>
                        {/* O aviso sai uma vez, quando a campanha entra no ar. Só o fato:
                            prometer "vai avisar" mentiria com o FCM desligado no servidor. */}
                        {c.avisadaEm && (
                          <div className="mt-1 flex items-center gap-1.5 text-xs" style={{ color: 'var(--texto-suave)' }}>
                            <Icone nome="celular" tamanho={13} />
                            Aviso enviado aos celulares em {dataCurta(c.avisadaEm)}
                          </div>
                        )}

                        <div className="mt-auto flex items-center gap-1.5 pt-4">
                          <button
                            className="alvo btn btn-secundario flex-1 px-3"
                            disabled={ocupado === c.id || (!c.publicada && !c.imagemUrl)}
                            title={!c.publicada && !c.imagemUrl ? 'Envie a imagem antes de publicar' : undefined}
                            onClick={() =>
                              tentar(
                                c.id,
                                () => api.editarCampanha(c.id, { publicada: !c.publicada }),
                                c.publicada ? 'Campanha tirada do ar.' : 'Campanha publicada na home do app.',
                              )
                            }
                          >
                            <Icone nome={c.publicada ? 'olhoFechado' : 'olho'} tamanho={15} />
                            {c.publicada ? 'Tirar do ar' : 'Publicar'}
                          </button>
                          <button
                            className="alvo btn btn-secundario px-3"
                            onClick={() => setEditando(rascunhoDe(c))}
                            aria-label="Editar"
                            title="Editar"
                          >
                            <Icone nome="editar" tamanho={15} />
                          </button>
                          {filtro === 'todas' && (
                            <>
                              <button
                                className="alvo btn btn-secundario px-2"
                                disabled={indice === 0 || ocupado !== null}
                                onClick={() => mover(c, -1)}
                                aria-label="Mostrar antes no carrossel"
                                title="Mostrar antes"
                              >
                                <Icone nome="cima" tamanho={15} />
                              </button>
                              <button
                                className="alvo btn btn-secundario px-2"
                                disabled={indice === (campanhas?.length ?? 0) - 1 || ocupado !== null}
                                onClick={() => mover(c, 1)}
                                aria-label="Mostrar depois no carrossel"
                                title="Mostrar depois"
                              >
                                <Icone nome="baixo" tamanho={15} />
                              </button>
                            </>
                          )}
                          <button
                            className="alvo btn btn-perigo px-3"
                            disabled={ocupado === c.id}
                            onClick={() => {
                              if (!window.confirm(`Excluir "${c.titulo}"? Ela sai da home do app na hora.`)) return;
                              void tentar(c.id, () => api.excluirCampanha(c.id), 'Campanha excluída.');
                            }}
                            aria-label="Excluir"
                            title="Excluir"
                          >
                            <Icone nome="lixo" tamanho={15} />
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <aside className="hidden lg:block">
            <div className="sticky top-24">
              <span className="kicker">Agora no app</span>
              <p className="mb-3 mt-1 text-xs" style={{ color: 'var(--texto-suave)' }}>
                O que um assinante vê ao abrir a home neste momento.
              </p>
              <Celular campanhas={noAr.map((c) => ({ imagem: c.imagemUrl, titulo: c.titulo, tipo: c.tipo }))} />
            </div>
          </aside>
        </div>
      </main>

      {editando && (
        <Gaveta
          inicial={editando}
          aoFechar={() => setEditando(null)}
          aoSalvar={async (msg) => {
            setEditando(null);
            setErro(null);
            setOk(msg);
            await carregar();
          }}
        />
      )}
    </>
  );
}

// ------------------------------------------------------------ pré-visualização

/** Um celular estilizado com o cartão "Campanhas ativas" como o app desenha. */
function Celular({
  campanhas,
}: {
  campanhas: { imagem: string | null; titulo: string; tipo: TipoDeCampanha }[];
}) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (campanhas.length < 2) return;
    const t = window.setInterval(() => setI((x) => (x + 1) % campanhas.length), 4000);
    return () => window.clearInterval(t);
  }, [campanhas.length]);
  const atual = campanhas[i % Math.max(campanhas.length, 1)];

  return (
    <div
      className="mx-auto w-[280px] rounded-[36px] p-3"
      style={{ background: '#0b1220', boxShadow: 'var(--shadow-3)', border: '1px solid var(--line-strong)' }}
    >
      <div className="overflow-hidden rounded-[26px]" style={{ background: '#f2f5fa', color: '#0a1c2e' }}>
        <div
          className="px-4 pb-4 pt-6 text-white"
          style={{ background: 'linear-gradient(135deg, #01017a, #2100cf)' }}
        >
          <div className="text-[13px] font-extrabold">Boa tarde, Maria</div>
          <div className="mt-1 flex items-center gap-1.5 text-[10px] opacity-90">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: '#2fd6a0' }} /> Contrato ativo
          </div>
        </div>
        <div className="p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[12px] font-extrabold">Campanhas ativas</span>
            {campanhas.length > 0 && (
              <span className="text-[10px]" style={{ color: '#5d7890' }}>
                {(i % campanhas.length) + 1}/{campanhas.length}
              </span>
            )}
          </div>
          <div className="relative aspect-video overflow-hidden rounded-xl" style={{ background: '#dfe7f1' }}>
            {atual?.imagem ? (
              <img src={atual.imagem} alt={atual.titulo} className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full items-center justify-center px-4 text-center text-[11px]" style={{ color: '#5d7890' }}>
                {campanhas.length === 0 ? 'Nenhuma campanha no ar — o cartão fica escondido.' : 'Sem imagem'}
              </div>
            )}
          </div>
          {campanhas.length > 1 && (
            <div className="mt-2 flex justify-center gap-1">
              {campanhas.map((_, k) => (
                <span
                  key={k}
                  className="h-1.5 rounded-full transition-all"
                  style={{ width: k === i % campanhas.length ? 14 : 6, background: k === i % campanhas.length ? '#0b74ff' : '#c3d0de' }}
                />
              ))}
            </div>
          )}
          <div className="mt-3 space-y-2">
            {[0, 1].map((k) => (
              <div key={k} className="h-10 rounded-xl" style={{ background: '#fff', border: '1px solid #dbe4ee' }} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------- gaveta

function Gaveta({
  inicial,
  aoFechar,
  aoSalvar,
}: {
  inicial: Rascunho;
  aoFechar: () => void;
  aoSalvar: (mensagem: string) => Promise<void>;
}) {
  const [r, setR] = useState<Rascunho>(inicial);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [previa, setPrevia] = useState<string | null>(inicial.imagemAtual);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [progresso, setProgresso] = useState<number | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const fechar = (e: KeyboardEvent) => e.key === 'Escape' && !salvando && aoFechar();
    window.addEventListener('keydown', fechar);
    return () => window.removeEventListener('keydown', fechar);
  }, [aoFechar, salvando]);

  useEffect(() => () => {
    if (previa?.startsWith('blob:')) URL.revokeObjectURL(previa);
  }, [previa]);

  const mudar = <K extends keyof Rascunho>(k: K, v: Rascunho[K]) => setR((x) => ({ ...x, [k]: v }));

  async function escolher(f: File | undefined) {
    setErro(null);
    setAviso(null);
    if (!f) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) {
      setErro('Use uma imagem JPG, PNG ou WebP.');
      return;
    }
    if (f.size > LIMITE_BYTES) {
      setErro(`A imagem tem ${(f.size / 1024 / 1024).toFixed(1)} MB. O limite é 5 MB — exporte em JPG ou WebP.`);
      return;
    }
    const d = await dimensoes(f);
    if (d) {
      const proporcao = d.largura / d.altura;
      if (Math.abs(proporcao - PROPORCAO) > 0.12) {
        setAviso(
          `A imagem tem ${d.largura}×${d.altura}. O cartão do app é 16:9 (${TAMANHO_SUGERIDO}); as bordas vão ser cortadas.`,
        );
      } else if (d.largura < 800) {
        setAviso(`A imagem tem só ${d.largura} px de largura e pode ficar borrada. Prefira ${TAMANHO_SUGERIDO}.`);
      }
    }
    setArquivo(f);
    setPrevia(URL.createObjectURL(f));
  }

  async function salvar(publicar: boolean) {
    setErro(null);
    if (r.titulo.trim().length < 3) {
      setErro('Dê um título com pelo menos 3 letras — ele é lido para quem usa leitor de tela.');
      return;
    }
    if (r.acao === 'link' && !r.link.startsWith('https://')) {
      setErro('O link precisa começar com https://.');
      return;
    }
    if (publicar && !arquivo && !r.imagemAtual) {
      setErro('Envie a imagem antes de publicar.');
      return;
    }
    setSalvando(true);
    try {
      const dados = {
        tipo: r.tipo,
        titulo: r.titulo.trim(),
        subtitulo: r.subtitulo.trim() || null,
        acao: r.acao,
        link: r.acao === 'link' ? r.link.trim() : null,
        comecaEm: r.comecaEm ? paraIso(r.comecaEm) : undefined,
        terminaEm: r.terminaEm ? paraIso(r.terminaEm) : null,
      };
      const salva = r.id ? await api.editarCampanha(r.id, dados) : await api.criarCampanha(dados);

      if (arquivo) {
        setProgresso(0);
        const envio = await api.pedirEnvioDaImagem(salva.id, {
          contentType: arquivo.type as 'image/jpeg' | 'image/png' | 'image/webp',
          tamanhoBytes: arquivo.size,
        });
        await enviarComProgresso(envio.url, arquivo, setProgresso);
      }

      if (publicar !== r.publicada || (publicar && !r.id)) {
        await api.editarCampanha(salva.id, { publicada: publicar });
      }

      await aoSalvar(
        publicar
          ? 'Campanha publicada. Ela aparece na home do app dentro do período escolhido.'
          : 'Campanha salva como rascunho.',
      );
    } catch (e) {
      setErro(
        e instanceof ErroDaApi
          ? e.message
          : 'Não deu para enviar a imagem. Confira a conexão e tente de novo.',
      );
    } finally {
      setSalvando(false);
      setProgresso(null);
    }
  }

  const t = tipoDe(r.tipo);

  return (
    <>
      <div className="gaveta-veu" onClick={() => !salvando && aoFechar()} aria-hidden="true" />
      <section className="gaveta" role="dialog" aria-modal="true" aria-labelledby="titulo-gaveta">
        <header className="flex items-center gap-3 border-b px-6 py-4" style={{ borderColor: 'var(--line)' }}>
          <div className="min-w-0">
            <span className="kicker">{r.id ? 'Editar campanha' : 'Nova campanha'}</span>
            <h2 id="titulo-gaveta" className="truncate text-lg font-bold">
              {r.titulo || 'Sem título'}
            </h2>
          </div>
          <button className="btn btn-secundario ml-auto h-9 w-9 p-0" onClick={aoFechar} aria-label="Fechar" disabled={salvando}>
            <Icone nome="fechar" tamanho={16} />
          </button>
        </header>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          <fieldset>
            <legend className="mb-2 text-xs font-semibold">Tipo</legend>
            <div className="grid grid-cols-3 gap-2">
              {TIPOS.map((x) => (
                <button
                  key={x.valor}
                  type="button"
                  onClick={() =>
                    setR((v) => ({
                      ...v,
                      tipo: x.valor,
                      acao: x.valor === 'sorteio' && v.acao === 'nenhuma' ? 'sorteio' : v.acao,
                    }))
                  }
                  aria-pressed={r.tipo === x.valor}
                  className={`rounded-xl border p-3 text-left transition-colors ${
                    r.tipo === x.valor ? `pilula-${x.cor}` : ''
                  }`}
                  style={r.tipo === x.valor ? { borderWidth: 1.5 } : { borderColor: 'var(--line)', background: 'var(--surface-2)' }}
                >
                  <Icone nome={x.icone} tamanho={20} />
                  <div className="mt-2 text-sm font-bold">{x.rotulo}</div>
                  <div className="text-[11px] leading-snug opacity-75">{x.descricao}</div>
                </button>
              ))}
            </div>
          </fieldset>

          <div>
            <div className="mb-2 flex items-baseline justify-between">
              <span className="text-xs font-semibold">Imagem da campanha</span>
              <span className="text-[11px]" style={{ color: 'var(--texto-suave)' }}>
                16:9 · {TAMANHO_SUGERIDO} · até 5 MB
              </span>
            </div>
            <div
              className="zona-envio relative overflow-hidden"
              data-arrastando={arrastando}
              onDragOver={(e) => {
                e.preventDefault();
                setArrastando(true);
              }}
              onDragLeave={() => setArrastando(false)}
              onDrop={(e) => {
                e.preventDefault();
                setArrastando(false);
                void escolher(e.dataTransfer.files[0]);
              }}
            >
              <button
                type="button"
                className="block aspect-video w-full"
                onClick={() => entrada.current?.click()}
                aria-label={previa ? 'Trocar a imagem' : 'Escolher a imagem'}
              >
                {previa ? (
                  <img src={previa} alt="" className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
                    <span
                      className="flex h-12 w-12 items-center justify-center rounded-full"
                      style={{ background: 'var(--info-bg)', color: 'var(--info-text)' }}
                    >
                      <Icone nome="envio" tamanho={22} />
                    </span>
                    <span className="text-sm font-semibold">Arraste a imagem aqui</span>
                    <span className="text-xs" style={{ color: 'var(--texto-suave)' }}>
                      ou clique para escolher no computador
                    </span>
                  </span>
                )}
              </button>
              {previa && (
                <button
                  type="button"
                  className="btn btn-secundario absolute bottom-3 right-3 h-9 px-3 text-xs"
                  onClick={() => entrada.current?.click()}
                >
                  <Icone nome="imagem" tamanho={14} /> Trocar imagem
                </button>
              )}
              {progresso !== null && (
                <div className="absolute inset-x-0 bottom-0 h-1.5" style={{ background: 'var(--surface-3)' }}>
                  <div className="h-full transition-all" style={{ width: `${progresso}%`, background: 'var(--grad-brand)' }} />
                </div>
              )}
            </div>
            <input
              ref={entrada}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => void escolher(e.target.files?.[0])}
            />
            {aviso && (
              <p className="mt-2 rounded-lg border p-2.5 text-xs pilula-atencao" style={{ fontWeight: 500 }}>
                {aviso}
              </p>
            )}
          </div>

          <Campo rotulo="Título" dica="Não aparece por cima da arte: é o texto que o leitor de tela lê e o nome no painel.">
            <input
              className={ENTRADA}
              value={r.titulo}
              maxLength={120}
              placeholder={
                r.tipo === 'manutencao'
                  ? 'Manutenção programada no bairro Centro'
                  : r.tipo === 'sorteio'
                    ? 'Sorteio de uma TV 50" para quem está em dia'
                    : 'Upgrade para 1 Giga pelo mesmo preço'
              }
              onChange={(e) => mudar('titulo', e.target.value)}
            />
          </Campo>

          <Campo rotulo="Descrição curta (opcional)" dica="Aparece abaixo da imagem no app.">
            <input
              className={ENTRADA}
              value={r.subtitulo}
              maxLength={200}
              onChange={(e) => mudar('subtitulo', e.target.value)}
            />
          </Campo>

          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Entra no ar em">
              <input
                type="datetime-local"
                className={ENTRADA}
                value={r.comecaEm}
                onChange={(e) => mudar('comecaEm', e.target.value)}
              />
            </Campo>
            <Campo rotulo="Sai do ar em" dica="Vazio: fica até alguém tirar.">
              <input
                type="datetime-local"
                className={ENTRADA}
                value={r.terminaEm}
                onChange={(e) => mudar('terminaEm', e.target.value)}
              />
            </Campo>
          </div>

          <Campo rotulo="Ao tocar na imagem">
            <select className={ENTRADA} value={r.acao} onChange={(e) => mudar('acao', e.target.value as AcaoDaCampanha)}>
              {ACOES.map((a) => (
                <option key={a.valor} value={a.valor}>
                  {a.rotulo}
                </option>
              ))}
            </select>
          </Campo>

          {r.acao === 'link' && (
            <Campo rotulo="Link" dica="Abre no navegador do celular, fora do app.">
              <input
                type="url"
                className={ENTRADA}
                placeholder="https://updown.com.br/promocao"
                value={r.link}
                onChange={(e) => mudar('link', e.target.value)}
              />
            </Campo>
          )}

          <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--texto-suave)' }}>
            <span className={`pilula pilula-${t.cor}`}>
              <Icone nome={t.icone} tamanho={12} /> {t.rotulo}
            </span>
            {r.publicada ? 'Publicada — as mudanças valem na hora.' : 'Ainda não publicada.'}
          </div>

          {erro && <Aviso texto={erro} />}
        </div>

        <footer className="flex flex-wrap items-center gap-2 border-t px-6 py-4" style={{ borderColor: 'var(--line)' }}>
          {progresso !== null && (
            <span className="text-xs" style={{ color: 'var(--texto-suave)' }}>
              Enviando imagem… {progresso}%
            </span>
          )}
          <div className="ml-auto flex gap-2">
            <Botao tipo="secundario" onClick={() => void salvar(false)} desligado={salvando}>
              {r.publicada ? 'Salvar e tirar do ar' : 'Salvar rascunho'}
            </Botao>
            <Botao onClick={() => void salvar(true)} desligado={salvando}>
              {salvando ? 'Salvando…' : r.publicada ? 'Salvar' : 'Salvar e publicar'}
            </Botao>
          </div>
        </footer>
      </section>
    </>
  );
}
