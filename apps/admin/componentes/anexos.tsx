'use client';

import { useEffect, useRef, useState } from 'react';
import type { MidiaDaMensagem } from '@updown/contracts';
import { Icone } from './icones';

/** O que o atendente pode anexar — os mesmos tipos que a API aceita (`LIMITES`). */
export const TIPOS_ACEITOS = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/mp4',
  'application/pdf',
  'audio/mpeg',
  'audio/mp4',
  'audio/ogg',
  'audio/webm',
];

const LIMITE_EM_MB: Record<string, number> = { image: 25, video: 100, audio: 20, application: 10 };

/** Recusa aqui o que a API recusaria, com a frase certa — antes de subir 100 MB à toa. */
export function problemaDoArquivo(arquivo: File): string | null {
  if (!TIPOS_ACEITOS.includes(arquivo.type)) {
    return 'Este tipo de arquivo não é aceito. Envie foto (JPG, PNG, WebP), vídeo MP4, PDF ou áudio.';
  }
  const limite = LIMITE_EM_MB[arquivo.type.split('/')[0]!] ?? 10;
  if (arquivo.size > limite * 1024 * 1024) return `Arquivo maior que o limite de ${limite} MB.`;
  return null;
}

const tamanho = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;

/**
 * Um anexo dentro da bolha: foto, áudio, vídeo ou PDF.
 *
 * As URLs são assinadas por 60 s (§6.4). Foto carrega na hora; áudio e vídeo só
 * baixam no play (`preload="none"`), e aí a URL pode ter vencido — o erro de carga
 * pede a conversa de novo (`aoExpirar`), que volta com URLs novas.
 */
export function MidiaNaBolha({
  midia,
  aoExpirar,
}: {
  midia: MidiaDaMensagem;
  aoExpirar: () => void;
}) {
  if (!midia.liberada || !midia.url) {
    // Varredura e remoção de EXIF acontecem no worker; quando terminam, a mensagem
    // chega de novo pelo socket já com o arquivo.
    return (
      <span className="inline-flex items-center gap-2 text-xs opacity-80">
        <span className="h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" />
        Preparando o arquivo…
      </span>
    );
  }

  if (midia.mime.startsWith('image/')) {
    return (
      <a href={midia.url} target="_blank" rel="noopener noreferrer" title="Abrir a foto em tamanho real">
        {/* eslint-disable-next-line @next/next/no-img-element -- URL assinada e externa: o otimizador do Next não a alcança */}
        <img
          src={midia.urlMiniatura ?? midia.url}
          alt="Foto enviada na conversa"
          className="max-h-64 rounded-lg"
          onError={aoExpirar}
        />
      </a>
    );
  }

  if (midia.mime.startsWith('audio/')) {
    return (
      <audio controls preload="none" src={midia.url} onError={aoExpirar} className="w-64 max-w-full">
        Seu navegador não toca este áudio.
      </audio>
    );
  }

  if (midia.mime.startsWith('video/')) {
    return (
      <video controls preload="none" src={midia.url} onError={aoExpirar} className="max-h-64 rounded-lg" />
    );
  }

  return (
    <a
      href={midia.url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-2 underline"
    >
      <Icone nome="documento" />
      {midia.mime === 'application/pdf' ? 'Documento PDF' : 'Arquivo'} · {tamanho(midia.tamanhoBytes)}
    </a>
  );
}

/** Formato que o navegador sabe gravar, na ordem de preferência. Todos a API aceita. */
function formatoDeGravacao(): { gravar: string; mime: string } | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const opcoes = [
    { gravar: 'audio/webm;codecs=opus', mime: 'audio/webm' },
    { gravar: 'audio/ogg;codecs=opus', mime: 'audio/ogg' },
    { gravar: 'audio/mp4', mime: 'audio/mp4' },
  ];
  return opcoes.find((o) => MediaRecorder.isTypeSupported(o.gravar)) ?? null;
}

export interface Gravacao {
  audio: Blob;
  mime: string;
  segundos: number;
}

/**
 * Mensagem de voz pelo console. Clique para gravar, clique para parar e enviar —
 * no mouse, "segurar" como no app cansaria a mão e soltaria o botão sem querer.
 */
export function GravadorDeAudio({
  desabilitado,
  aoConcluir,
  aoErro,
}: {
  desabilitado: boolean;
  aoConcluir: (g: Gravacao) => void;
  aoErro: (mensagem: string) => void;
}) {
  const [gravando, setGravando] = useState(false);
  const [segundos, setSegundos] = useState(0);
  const gravador = useRef<MediaRecorder | null>(null);
  const partes = useRef<Blob[]>([]);
  const inicio = useRef(0);
  const descartar = useRef(false);

  useEffect(() => {
    if (!gravando) return;
    const t = setInterval(() => {
      const s = Math.floor((Date.now() - inicio.current) / 1000);
      setSegundos(s);
      if (s >= 600) gravador.current?.stop(); // o limite da API é 10 min
    }, 250);
    return () => clearInterval(t);
  }, [gravando]);

  // Sair da página no meio de uma gravação solta o microfone.
  useEffect(
    () => () => {
      descartar.current = true;
      gravador.current?.stop();
    },
    [],
  );

  async function comecar() {
    const formato = formatoDeGravacao();
    if (!formato) {
      aoErro('Este navegador não grava áudio. Use o Chrome, o Edge ou o Firefox.');
      return;
    }
    let fluxo: MediaStream;
    try {
      fluxo = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      aoErro('O navegador não liberou o microfone. Permita o acesso no cadeado da barra de endereço.');
      return;
    }
    const r = new MediaRecorder(fluxo, { mimeType: formato.gravar });
    partes.current = [];
    descartar.current = false;
    r.ondataavailable = (e) => {
      if (e.data.size > 0) partes.current.push(e.data);
    };
    r.onstop = () => {
      fluxo.getTracks().forEach((t) => t.stop());
      setGravando(false);
      const duracao = Math.max(1, Math.round((Date.now() - inicio.current) / 1000));
      if (descartar.current) return;
      if (duracao < 1 || partes.current.length === 0) return;
      aoConcluir({ audio: new Blob(partes.current, { type: formato.mime }), mime: formato.mime, segundos: duracao });
    };
    gravador.current = r;
    inicio.current = Date.now();
    setSegundos(0);
    r.start();
    setGravando(true);
  }

  function parar(cancelar: boolean) {
    descartar.current = cancelar;
    gravador.current?.stop();
  }

  if (gravando) {
    const mm = String(Math.floor(segundos / 60)).padStart(2, '0');
    const ss = String(segundos % 60).padStart(2, '0');
    return (
      <div
        className="flex items-center gap-2 rounded-lg px-3"
        style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)' }}
        role="status"
      >
        <span className="h-2 w-2 animate-pulse rounded-full" style={{ background: 'var(--danger-500)' }} />
        <span className="font-mono text-sm tabular-nums">{mm}:{ss}</span>
        <button type="button" onClick={() => parar(true)} className="alvo px-2 text-sm underline">
          Cancelar
        </button>
        <button
          type="button"
          onClick={() => parar(false)}
          className="alvo rounded-lg px-3 text-sm font-bold text-white"
          style={{ background: 'var(--marca-vivid)' }}
        >
          Enviar áudio
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void comecar()}
      disabled={desabilitado}
      title="Gravar mensagem de voz"
      aria-label="Gravar mensagem de voz"
      className="alvo grid place-items-center rounded-lg border px-3 disabled:opacity-40"
      style={{ borderColor: 'var(--borda)' }}
    >
      <Icone nome="microfone" />
    </button>
  );
}
