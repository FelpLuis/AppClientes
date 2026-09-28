'use client';

import { useCallback, useEffect, useState } from 'react';
import type { VideoNoPainel } from '@updown/contracts';
import { Cabecalho } from '../../componentes/cabecalho';
import { Aviso, Botao, Campo, Cartao, ENTRADA, Etiqueta, Titulo } from '../../componentes/painel';
import { api, ErroDaApi } from '../../lib/api';

const CATEGORIAS = [
  { valor: 'suporte', rotulo: 'Suporte' },
  { valor: 'fatura', rotulo: 'Fatura' },
  { valor: 'seguranca', rotulo: 'Segurança' },
] as const;

type Categoria = (typeof CATEGORIAS)[number]['valor'];

/** Lê a duração do MP4 no próprio navegador, sem subir nada. */
function duracaoDoArquivo(arquivo: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(arquivo);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(video.duration) ? Math.round(video.duration) : 0);
    };
    video.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(0);
    };
    video.src = url;
  });
}

/** PUT direto no armazenamento, com progresso — `fetch` não informa progresso de envio. */
function enviarComProgresso(url: string, arquivo: File, aoAvancar: (pct: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Type', arquivo.type);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) aoAvancar(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`HTTP ${xhr.status}`)));
    xhr.onerror = () => reject(new Error('rede'));
    xhr.send(arquivo);
  });
}

function duracaoLegivel(s: number): string {
  if (!s) return '—';
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Vídeos do app (§11).
 *
 * O arquivo vai do navegador direto para o armazenamento, por URL assinada: a API
 * não segura 1 GB em memória. MP4 (H.264), que qualquer celular toca. Publicar só
 * depois de o arquivo chegar — a API recusa o contrário.
 */
export default function Videos() {
  const [videos, setVideos] = useState<VideoNoPainel[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [envios, setEnvios] = useState<Record<string, number>>({});
  const [novo, setNovo] = useState({ titulo: '', descricao: '', categoria: 'suporte' as Categoria, ordem: 1 });
  const [criando, setCriando] = useState(false);

  const carregar = useCallback(async () => {
    try {
      setVideos(await api.videos());
    } catch (e) {
      setErro(e instanceof ErroDaApi ? e.message : 'Não deu para carregar os vídeos.');
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function tentar(acao: () => Promise<unknown>, sucesso?: string) {
    setErro(null);
    setOk(null);
    try {
      await acao();
      if (sucesso) setOk(sucesso);
      await carregar();
    } catch (e) {
      setErro(e instanceof ErroDaApi ? e.message : 'Não deu certo. Tente de novo.');
    }
  }

  async function criar() {
    setCriando(true);
    await tentar(
      () =>
        api.criarVideo({
          titulo: novo.titulo,
          descricao: novo.descricao || null,
          categoria: novo.categoria,
          ordem: novo.ordem,
        }),
      'Vídeo cadastrado. Agora envie o arquivo MP4.',
    );
    setNovo({ titulo: '', descricao: '', categoria: 'suporte', ordem: 1 });
    setCriando(false);
  }

  async function enviar(v: VideoNoPainel, tipo: 'video' | 'capa', arquivo: File) {
    setErro(null);
    setOk(null);
    const contentType = arquivo.type as 'video/mp4' | 'image/jpeg' | 'image/png';
    if (tipo === 'video' && contentType !== 'video/mp4') {
      setErro('O vídeo precisa ser MP4.');
      return;
    }
    if (tipo === 'capa' && contentType !== 'image/jpeg' && contentType !== 'image/png') {
      setErro('A capa precisa ser JPG ou PNG.');
      return;
    }
    const chave = `${v.id}:${tipo}`;
    try {
      const destino = await api.pedirEnvio(v.id, { tipo, contentType, tamanhoBytes: arquivo.size });
      setEnvios((e) => ({ ...e, [chave]: 0 }));
      await enviarComProgresso(destino.url, arquivo, (pct) => setEnvios((e) => ({ ...e, [chave]: pct })));
      if (tipo === 'video') {
        const duracao = await duracaoDoArquivo(arquivo);
        if (duracao) await api.editarVideo(v.id, { duracaoSegundos: duracao });
      }
      setOk(tipo === 'video' ? `Vídeo "${v.titulo}" enviado. Já pode publicar.` : 'Capa enviada.');
      await carregar();
    } catch (e) {
      setErro(
        e instanceof ErroDaApi
          ? e.message
          : 'O envio falhou no meio. Confira a internet e tente de novo — o arquivo anterior continua lá.',
      );
    } finally {
      setEnvios((e) => {
        const { [chave]: _, ...resto } = e;
        return resto;
      });
    }
  }

  return (
    <>
      <Cabecalho />
      <main id="conteudo" className="mx-auto max-w-5xl p-6">
        <Titulo
          titulo="Vídeos do app"
          descricao="Cadastre, envie o MP4 e publique. Só vídeo publicado aparece no app, e só para contrato ativo."
        />

        <div className="mt-6">
          <Cartao destaque>
            <h2 className="font-bold">Novo vídeo</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Campo rotulo="Título">
                <input className={ENTRADA} value={novo.titulo} maxLength={120}
                  onChange={(e) => setNovo({ ...novo, titulo: e.target.value })} />
              </Campo>
              <Campo rotulo="Categoria">
                <select className={ENTRADA} value={novo.categoria}
                  onChange={(e) => setNovo({ ...novo, categoria: e.target.value as Categoria })}>
                  {CATEGORIAS.map((c) => <option key={c.valor} value={c.valor}>{c.rotulo}</option>)}
                </select>
              </Campo>
              <Campo rotulo="Descrição" dica="Aparece embaixo do título no app. Opcional.">
                <textarea className={ENTRADA} rows={2} maxLength={600} value={novo.descricao}
                  onChange={(e) => setNovo({ ...novo, descricao: e.target.value })} />
              </Campo>
              <Campo rotulo="Ordem" dica="Menor aparece primeiro dentro da categoria.">
                <input type="number" min={1} max={999} className={ENTRADA} value={novo.ordem}
                  onChange={(e) => setNovo({ ...novo, ordem: Number(e.target.value) || 1 })} />
              </Campo>
            </div>
            <div className="mt-3">
              <Botao onClick={criar} desligado={criando || novo.titulo.trim().length < 3}>
                Cadastrar vídeo
              </Botao>
            </div>
          </Cartao>
        </div>

        <Aviso texto={erro} />
        <Aviso texto={ok} tipo="ok" />

        <div className="mt-6 grid gap-3">
          {videos.length === 0 && (
            <p className="text-sm" style={{ color: 'var(--texto-suave)' }}>Nenhum vídeo cadastrado ainda.</p>
          )}
          {videos.map((v) => {
            const progressoVideo = envios[`${v.id}:video`];
            const progressoCapa = envios[`${v.id}:capa`];
            return (
              <Cartao key={v.id}>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="mr-auto font-bold">{v.titulo}</h3>
                  <Etiqueta texto={CATEGORIAS.find((c) => c.valor === v.categoria)?.rotulo ?? v.categoria} cor="neutro" />
                  {v.publicado ? <Etiqueta texto="Publicado" cor="ok" /> : <Etiqueta texto="Rascunho" cor="atencao" />}
                  {!v.temArquivo && <Etiqueta texto="Sem arquivo" cor="perigo" />}
                </div>
                {v.descricao && <p className="mt-1 text-sm" style={{ color: 'var(--texto-suave)' }}>{v.descricao}</p>}
                <p className="mt-1 text-xs" style={{ color: 'var(--texto-suave)' }}>
                  Duração {duracaoLegivel(v.duracaoSegundos)} · ordem {v.ordem} · {v.visualizacoes} visualizações ·{' '}
                  {v.temCapa ? 'com capa' : 'sem capa'}
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <label className="alvo cursor-pointer rounded px-4 py-2 text-sm font-semibold"
                    style={{ background: 'var(--superficie-2)' }}>
                    {v.temArquivo ? 'Trocar o MP4' : 'Enviar o MP4'}
                    <input type="file" accept="video/mp4" className="hidden" disabled={progressoVideo !== undefined}
                      onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void enviar(v, 'video', f); }} />
                  </label>
                  <label className="alvo cursor-pointer rounded px-4 py-2 text-sm font-semibold"
                    style={{ background: 'var(--superficie-2)' }}>
                    {v.temCapa ? 'Trocar a capa' : 'Enviar capa'}
                    <input type="file" accept="image/jpeg,image/png" className="hidden" disabled={progressoCapa !== undefined}
                      onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void enviar(v, 'capa', f); }} />
                  </label>
                  {v.publicado ? (
                    <Botao tipo="secundario" onClick={() => tentar(() => api.editarVideo(v.id, { publicado: false }), 'Vídeo tirado do app.')}>
                      Despublicar
                    </Botao>
                  ) : (
                    <Botao desligado={!v.temArquivo} onClick={() => tentar(() => api.editarVideo(v.id, { publicado: true }), 'Vídeo publicado no app.')}>
                      Publicar
                    </Botao>
                  )}
                  <Botao tipo="perigo" onClick={() => {
                    if (window.confirm(`Excluir "${v.titulo}"? Ele sai do app e desta lista agora.`)) {
                      void tentar(() => api.excluirVideo(v.id), 'Vídeo excluído.');
                    }
                  }}>
                    Excluir
                  </Botao>
                </div>

                {progressoVideo !== undefined && <Progresso rotulo="Enviando o vídeo" pct={progressoVideo} />}
                {progressoCapa !== undefined && <Progresso rotulo="Enviando a capa" pct={progressoCapa} />}
              </Cartao>
            );
          })}
        </div>
      </main>
    </>
  );
}

function Progresso({ rotulo, pct }: { rotulo: string; pct: number }) {
  return (
    <div className="mt-3">
      <div className="flex justify-between text-xs"><span>{rotulo}…</span><span>{pct}%</span></div>
      <div className="mt-1 h-2 rounded" style={{ background: 'var(--superficie-2)' }}>
        <div className="h-2 rounded" style={{ width: `${pct}%`, background: 'var(--marca-vivid)' }} />
      </div>
      <p className="mt-1 text-xs" style={{ color: 'var(--texto-suave)' }}>Não feche esta aba até terminar.</p>
    </div>
  );
}
