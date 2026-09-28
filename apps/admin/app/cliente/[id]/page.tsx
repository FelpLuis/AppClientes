'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Chamado, EventoWs, LinhaDoTempoDeAuditoria, Mensagem } from '@updown/contracts';
import { IndicadorAoVivo } from '../../../componentes/ao-vivo';
import {
  GravadorDeAudio,
  MidiaNaBolha,
  TIPOS_ACEITOS,
  problemaDoArquivo,
} from '../../../componentes/anexos';
import { Icone } from '../../../componentes/icones';
import { Cabecalho } from '../../../componentes/cabecalho';
import { LinhaDoTempo } from '../../../componentes/auditoria';
import { RevelarDocumento } from '../../../componentes/revelar-documento';
import { useEventosAoVivo } from '../../../lib/ao-vivo';
import { api, ErroDaApi } from '../../../lib/api';
import { hora, ROTULO_CANAL } from '../../../lib/formato';

type Aba = 'conversa' | 'auditoria';

const ROTULO_STATUS: Record<string, string> = {
  aberto: 'Aguardando atendimento',
  em_atendimento: 'Em atendimento',
  aguardando_cliente: 'Aguardando o cliente',
  fechado: 'Encerrado',
};

/** Junta sem duplicar: o evento do socket e a resposta do POST trazem a mesma mensagem. */
function mesclar(atuais: Mensagem[], novas: Mensagem[]): Mensagem[] {
  const porId = new Map(atuais.map((m) => [m.id, m]));
  for (const m of novas) porId.set(m.id, { ...porId.get(m.id), ...m });
  return [...porId.values()].sort((a, b) => a.criadaEm.localeCompare(b.criadaEm));
}

export default function TelaDoCliente() {
  const { id } = useParams<{ id: string }>();
  const chamadoId = useSearchParams().get('chamado');

  const [aba, setAba] = useState<Aba>('conversa');
  const [chamado, setChamado] = useState<Chamado | null>(null);
  const [mensagens, setMensagens] = useState<Mensagem[]>([]);
  const [auditoria, setAuditoria] = useState<LinhaDoTempoDeAuditoria | null>(null);
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [clienteDigitando, setClienteDigitando] = useState(false);
  const [clienteOnline, setClienteOnline] = useState<boolean | null>(null);
  const fimDaLista = useRef<HTMLLIElement>(null);
  const apagarDigitando = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const carregarMensagens = useCallback(async () => {
    if (!chamadoId) return;
    try {
      const [c, lista] = await Promise.all([api.chamado(chamadoId), api.mensagens(chamadoId)]);
      setChamado(c);
      setMensagens((atuais) => mesclar(atuais, lista));
    } catch (e) {
      setErro(e instanceof ErroDaApi ? e.message : 'Não deu para carregar a conversa.');
    }
  }, [chamadoId]);

  const aoVivo = useEventosAoVivo((evento: EventoWs) => {
    if (!chamadoId || evento.chamadoId !== chamadoId) return;
    switch (evento.tipo) {
      case 'mensagem.nova':
        setMensagens((atuais) => mesclar(atuais, [evento.mensagem]));
        if (evento.mensagem.remetente === 'customer') setClienteDigitando(false);
        break;
      case 'mensagem.lida':
        setMensagens((atuais) =>
          atuais.map((m) =>
            evento.mensagemIds.includes(m.id) ? { ...m, lidaEm: m.lidaEm ?? evento.lidaEm } : m,
          ),
        );
        break;
      case 'digitando':
        if (evento.quem !== 'customer') break;
        setClienteDigitando(evento.ativo);
        // O app manda "parei" quando o campo esvazia, mas o celular pode perder a
        // rede no meio. Sem prazo, o "digitando" ficaria na tela para sempre.
        if (apagarDigitando.current) clearTimeout(apagarDigitando.current);
        if (evento.ativo) apagarDigitando.current = setTimeout(() => setClienteDigitando(false), 8000);
        break;
      case 'presenca':
        if (evento.quem === 'customer') setClienteOnline(evento.online);
        break;
      case 'chamado.atualizado':
        void carregarMensagens();
        break;
    }
  }, chamadoId);

  useEffect(() => {
    void carregarMensagens();
    // Rede de segurança do socket, como na fila.
    const t = setInterval(() => void carregarMensagens(), aoVivo === 'ao_vivo' ? 60_000 : 5000);
    return () => clearInterval(t);
  }, [carregarMensagens, aoVivo]);

  // Quem está com a conversa na tela leu o que o cliente mandou. Marcar no banco é o
  // que faz o app mostrar "lida" — e o que zera o contador desta conversa na fila.
  useEffect(() => {
    if (!chamadoId || aba !== 'conversa') return;
    const naoLidas = mensagens
      .filter((m) => m.remetente === 'customer' && !m.lidaEm)
      .map((m) => m.id);
    if (naoLidas.length === 0) return;
    const agora = new Date().toISOString();
    setMensagens((atuais) =>
      atuais.map((m) => (naoLidas.includes(m.id) ? { ...m, lidaEm: agora } : m)),
    );
    api.marcarLidas(chamadoId, naoLidas).catch(() => {
      // Falhou: a próxima leitura traz de volta sem `lidaEm` e tenta de novo.
    });
  }, [chamadoId, aba, mensagens]);

  useEffect(() => {
    fimDaLista.current?.scrollIntoView({ block: 'end' });
  }, [mensagens.length, clienteDigitando]);

  // --------------------------------------------------------------- anexos

  const seletor = useRef<HTMLInputElement>(null);
  const [anexando, setAnexando] = useState<string | null>(null);

  /**
   * URL assinada vence em 60 s. Quando uma foto ou áudio falha ao carregar, pede a
   * conversa de novo — mas no máximo a cada 10 s: um arquivo quebrado de verdade não
   * pode virar uma consulta por renderização.
   */
  const ultimaRenovacao = useRef(0);
  const renovarUrls = useCallback(() => {
    if (Date.now() - ultimaRenovacao.current < 10_000) return;
    ultimaRenovacao.current = Date.now();
    void carregarMensagens();
  }, [carregarMensagens]);

  /** Sobe o arquivo e manda como mensagem, com o texto digitado como legenda. */
  async function enviarAnexo(arquivo: Blob, mime: string, descricao: string, segundos?: number) {
    if (!chamadoId) return;
    setAnexando(descricao);
    setErro(null);
    try {
      const midiaId = await api.enviarAnexo(chamadoId, arquivo, mime, segundos);
      const legenda = texto.trim();
      const enviada = await api.responder(chamadoId, legenda, `console-${Date.now()}`, [midiaId]);
      setTexto('');
      setMensagens((atuais) => mesclar(atuais, [enviada]));
      if (chamado?.status === 'aberto') setChamado(await api.chamado(chamadoId));
    } catch (e) {
      setErro(e instanceof ErroDaApi ? e.message : 'Não deu para enviar o anexo.');
    } finally {
      setAnexando(null);
    }
  }

  function anexarArquivo(arquivo: File) {
    const problema = problemaDoArquivo(arquivo);
    if (problema) {
      setErro(problema);
      return;
    }
    return enviarAnexo(arquivo, arquivo.type, `"${arquivo.name}"`);
  }

  async function encerrar() {
    if (!chamadoId) return;
    const nota = window.prompt(
      'Encerrar este atendimento? O cliente vê a conversa como encerrada no app.\n\n' +
        'Se quiser, escreva uma nota final (aparece para o cliente):',
      '',
    );
    if (nota === null) return;
    try {
      setChamado(await api.encerrar(chamadoId, nota.trim() || undefined));
      await carregarMensagens();
    } catch (e) {
      setErro(e instanceof ErroDaApi ? e.message : 'Não deu para encerrar.');
    }
  }

  useEffect(() => {
    if (aba !== 'auditoria' || auditoria) return;
    api
      .auditoria(id)
      .then(setAuditoria)
      .catch((e) =>
        setErro(e instanceof ErroDaApi ? e.message : 'Não deu para carregar a auditoria.'),
      );
  }, [aba, auditoria, id]);

  async function responder(e: React.FormEvent) {
    e.preventDefault();
    if (!chamadoId || !texto.trim()) return;
    setEnviando(true);
    try {
      const enviada = await api.responder(chamadoId, texto.trim(), `console-${Date.now()}`);
      setTexto('');
      setMensagens((atuais) => mesclar(atuais, [enviada]));
      // A primeira resposta muda o status para "em atendimento" (e carimba o SLA).
      if (chamado?.status === 'aberto') setChamado(await api.chamado(chamadoId));
    } catch (err) {
      setErro(err instanceof ErroDaApi ? err.message : 'Não deu para enviar.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <Cabecalho />
      <main id="conteudo" className="mx-auto max-w-4xl p-6">
        <div className="mb-4 flex gap-2">
          <BotaoDeAba ativo={aba === 'conversa'} onClick={() => setAba('conversa')} rotulo="Conversa" />
          <BotaoDeAba
            ativo={aba === 'auditoria'}
            onClick={() => setAba('auditoria')}
            rotulo="Auditoria"
          />
          <div className="ml-auto">
            <RevelarDocumento clienteId={id} />
          </div>
        </div>

        {erro ? (
          <p
            className="mb-4 rounded-lg p-3 text-sm"
            style={{ background: 'var(--perigo-fundo)', color: 'var(--perigo)' }}
          >
            {erro}
          </p>
        ) : null}

        {aba === 'conversa' ? (
          <div
            className="rounded-xl border"
            style={{ background: 'var(--superficie)', borderColor: 'var(--borda)' }}
          >
            {chamado ? (
              <div
                className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-3"
                style={{ borderColor: 'var(--borda)' }}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">
                    {chamado.assunto ?? ROTULO_CANAL[chamado.canal] ?? chamado.canal}
                  </p>
                  <p className="text-xs" style={{ color: 'var(--texto-suave)' }}>
                    <span className="font-mono">{chamado.protocolo}</span>
                    {' · '}
                    {ROTULO_CANAL[chamado.canal] ?? chamado.canal}
                    {' · '}
                    {ROTULO_STATUS[chamado.status] ?? chamado.status}
                    {clienteOnline === true ? ' · cliente com a conversa aberta' : ''}
                  </p>
                </div>
                <IndicadorAoVivo situacao={aoVivo} />
                {chamado.status !== 'fechado' ? (
                  <button
                    onClick={() => void encerrar()}
                    className="alvo rounded-lg border px-3 text-sm font-semibold"
                    style={{ borderColor: 'var(--borda)' }}
                  >
                    Encerrar atendimento
                  </button>
                ) : null}
              </div>
            ) : null}

            <ul className="max-h-[60vh] space-y-2 overflow-y-auto p-4">
              {mensagens.map((m) => (
                <Bolha key={m.id} mensagem={m} aoExpirar={renovarUrls} />
              ))}
              {mensagens.length === 0 ? (
                <li className="py-8 text-center text-sm" style={{ color: 'var(--texto-suave)' }}>
                  {chamadoId ? 'Conversa vazia.' : 'Escolha um chamado na fila.'}
                </li>
              ) : null}
              {clienteDigitando ? (
                <li className="text-xs italic" style={{ color: 'var(--texto-suave)' }}>
                  O cliente está digitando…
                </li>
              ) : null}
              <li ref={fimDaLista} aria-hidden />
            </ul>

            {chamado?.status === 'fechado' ? (
              <p
                className="border-t p-4 text-center text-sm"
                style={{ borderColor: 'var(--borda)', color: 'var(--texto-suave)' }}
              >
                Atendimento encerrado. Se o cliente escrever de novo, ele abre outra conversa
                pelo app e ela entra na <Link href="/fila" className="underline">fila</Link>.
              </p>
            ) : chamadoId ? (
              <form
                onSubmit={responder}
                className="flex flex-wrap gap-2 border-t p-3"
                style={{ borderColor: 'var(--borda)' }}
              >
                {anexando ? (
                  <p className="w-full text-xs" style={{ color: 'var(--texto-suave)' }} role="status">
                    Enviando {anexando}…
                  </p>
                ) : null}
                <input
                  ref={seletor}
                  type="file"
                  accept={TIPOS_ACEITOS.join(',')}
                  className="hidden"
                  onChange={(e) => {
                    const arquivo = e.target.files?.[0];
                    e.target.value = '';
                    if (arquivo) void anexarArquivo(arquivo);
                  }}
                />
                <button
                  type="button"
                  onClick={() => seletor.current?.click()}
                  disabled={enviando || Boolean(anexando)}
                  title="Anexar foto, vídeo, PDF ou áudio"
                  aria-label="Anexar foto, vídeo, PDF ou áudio"
                  className="alvo grid place-items-center rounded-lg border px-3 disabled:opacity-40"
                  style={{ borderColor: 'var(--borda)' }}
                >
                  <Icone nome="clipe" />
                </button>
                <GravadorDeAudio
                  desabilitado={enviando || Boolean(anexando)}
                  aoErro={setErro}
                  aoConcluir={(g) => void enviarAnexo(g.audio, g.mime, 'o áudio', g.segundos)}
                />
                <input
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                  placeholder="Escreva a resposta ao cliente"
                  className="alvo min-w-0 flex-1 rounded-lg border px-3"
                  style={{ borderColor: 'var(--borda)' }}
                />
                <button
                  type="submit"
                  disabled={enviando || !texto.trim()}
                  className="alvo rounded-lg px-5 font-bold text-white disabled:opacity-40"
                  style={{ background: 'var(--marca-vivid)' }}
                >
                  Enviar
                </button>
              </form>
            ) : null}
          </div>
        ) : auditoria ? (
          <LinhaDoTempo dados={auditoria} />
        ) : (
          <p style={{ color: 'var(--texto-suave)' }}>Carregando a linha do tempo…</p>
        )}
      </main>
    </>
  );
}

function Bolha({ mensagem, aoExpirar }: { mensagem: Mensagem; aoExpirar: () => void }) {
  const doCliente = mensagem.remetente === 'customer';

  if (mensagem.remetente === 'system') {
    return (
      <li className="flex justify-center">
        <span
          className="rounded-lg px-3 py-1.5 text-center text-xs"
          style={{ background: 'var(--superficie-2)', color: 'var(--texto-suave)' }}
        >
          {mensagem.texto} · {hora(mensagem.criadaEm)}
        </span>
      </li>
    );
  }

  return (
    <li className={doCliente ? 'flex justify-start' : 'flex justify-end'}>
      <div
        className="max-w-[75%] rounded-2xl px-4 py-2"
        style={{
          background: doCliente ? 'var(--superficie-2)' : 'var(--marca-vivid)',
          color: doCliente ? 'var(--texto)' : '#fff',
        }}
      >
        {mensagem.midias.length > 0 ? (
          <div className="mb-1 flex flex-col gap-2">
            {mensagem.midias.map((m) => (
              <MidiaNaBolha key={m.id} midia={m} aoExpirar={aoExpirar} />
            ))}
          </div>
        ) : null}
        {mensagem.texto ? <p className="whitespace-pre-wrap text-sm leading-relaxed">{mensagem.texto}</p> : null}
        <p className="mt-0.5 text-right text-[10px] opacity-70">
          {hora(mensagem.criadaEm)}
          {/* Confirmação de leitura só nas respostas do atendimento: é o que diz a quem
              atende se o cliente já viu a orientação. */}
          {!doCliente ? (mensagem.lidaEm ? ' · lida' : ' · enviada') : ''}
        </p>
      </div>
    </li>
  );
}

function BotaoDeAba({
  ativo,
  onClick,
  rotulo,
}: {
  ativo: boolean;
  onClick: () => void;
  rotulo: string;
}) {
  return (
    <button
      onClick={onClick}
      className="alvo rounded-lg px-4 text-sm font-semibold"
      style={{
        background: ativo ? 'var(--marca-vivid)' : 'var(--superficie)',
        color: ativo ? '#fff' : 'var(--texto)',
        border: `1px solid ${ativo ? 'var(--marca-vivid)' : 'var(--borda)'}`,
      }}
    >
      {rotulo}
    </button>
  );
}
