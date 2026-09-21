'use client';

import { useParams, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import type { LinhaDoTempoDeAuditoria, Mensagem } from '@updown/contracts';
import { Cabecalho } from '../../../componentes/cabecalho';
import { LinhaDoTempo } from '../../../componentes/auditoria';
import { RevelarDocumento } from '../../../componentes/revelar-documento';
import { api, ErroDaApi } from '../../../lib/api';
import { hora } from '../../../lib/formato';

type Aba = 'conversa' | 'auditoria';

export default function TelaDoCliente() {
  const { id } = useParams<{ id: string }>();
  const chamadoId = useSearchParams().get('chamado');

  const [aba, setAba] = useState<Aba>('conversa');
  const [mensagens, setMensagens] = useState<Mensagem[]>([]);
  const [auditoria, setAuditoria] = useState<LinhaDoTempoDeAuditoria | null>(null);
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const carregarMensagens = useCallback(async () => {
    if (!chamadoId) return;
    try {
      setMensagens(await api.mensagens(chamadoId));
    } catch (e) {
      setErro(e instanceof ErroDaApi ? e.message : 'Não deu para carregar a conversa.');
    }
  }, [chamadoId]);

  useEffect(() => {
    void carregarMensagens();
    const t = setInterval(() => void carregarMensagens(), 5000);
    return () => clearInterval(t);
  }, [carregarMensagens]);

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
      await api.responder(chamadoId, texto.trim(), `console-${Date.now()}`);
      setTexto('');
      await carregarMensagens();
    } catch (err) {
      setErro(err instanceof ErroDaApi ? err.message : 'Não deu para enviar.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <Cabecalho />
      <main className="mx-auto max-w-4xl p-6">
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
            <ul className="max-h-[60vh] space-y-2 overflow-y-auto p-4">
              {mensagens.map((m) => (
                <Bolha key={m.id} mensagem={m} />
              ))}
              {mensagens.length === 0 ? (
                <li className="py-8 text-center text-sm" style={{ color: 'var(--texto-suave)' }}>
                  {chamadoId ? 'Conversa vazia.' : 'Escolha um chamado na fila.'}
                </li>
              ) : null}
            </ul>

            {chamadoId ? (
              <form
                onSubmit={responder}
                className="flex gap-2 border-t p-3"
                style={{ borderColor: 'var(--borda)' }}
              >
                <input
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                  placeholder="Escreva a resposta ao cliente"
                  className="alvo flex-1 rounded-lg border px-3"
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

function Bolha({ mensagem }: { mensagem: Mensagem }) {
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
        <p className="text-sm leading-relaxed">{mensagem.texto ?? '(anexo)'}</p>
        {mensagem.midias.length > 0 ? (
          <p className="mt-1 text-[11px] opacity-70">{mensagem.midias.length} anexo(s)</p>
        ) : null}
        <p className="mt-0.5 text-right text-[10px] opacity-70">{hora(mensagem.criadaEm)}</p>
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
