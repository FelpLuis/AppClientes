'use client';

import { useEffect, useRef, useState } from 'react';
import { eventoWs, type EventoWs } from '@updown/contracts';
import { sessaoGuardada } from './api';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';

/**
 * Endereço do ws-gw. No servidor ele mora atrás do mesmo Caddy da API, em `/ws`
 * (`wss://api.updown.com.br/ws`); no desenvolvimento, na porta 3001. Derivar da URL
 * da API evita uma variável a mais no build do painel que alguém esqueceria.
 */
function enderecoDoSocket(): string {
  const explicito = process.env.NEXT_PUBLIC_WS_URL;
  if (explicito) return explicito;
  const url = new URL(API);
  const seguro = url.protocol === 'https:';
  if (url.port === '3000') url.port = '3001';
  return `${seguro ? 'wss' : 'ws'}://${url.host}/ws`;
}

export type SituacaoDoSocket = 'conectando' | 'ao_vivo' | 'sem_conexao';

/**
 * Eventos do atendimento em tempo real para o console.
 *
 * O gateway entrega ao atendente tudo o que acontece nos departamentos do papel dele
 * (o mesmo recorte da fila), sem precisar assinar sala. `assinar` só serve para a
 * conversa aberta receber o "digitando" do cliente.
 *
 * O token vai como subprotocolo (`bearer, <jwt>`): o navegador não deixa pôr header
 * no WebSocket, e query string acabaria no log do proxy.
 *
 * Caiu, reconecta com espera crescente (1 s → 30 s). Quem usa o hook continua com a
 * consulta periódica como rede de segurança — mais espaçada, porque agora ela só
 * cobre o intervalo em que o socket estiver fora.
 */
export function useEventosAoVivo(
  aoReceber: (evento: EventoWs) => void,
  assinar?: string | null,
): SituacaoDoSocket {
  const [situacao, setSituacao] = useState<SituacaoDoSocket>('conectando');
  // Ref, e não dependência do efeito: sem isto, cada render da página derrubaria e
  // reabriria o socket.
  const retorno = useRef(aoReceber);
  retorno.current = aoReceber;

  useEffect(() => {
    let socket: WebSocket | null = null;
    let tentativa = 0;
    let espera: ReturnType<typeof setTimeout> | undefined;
    let encerrado = false;

    const conectar = () => {
      const token = sessaoGuardada()?.accessToken;
      if (!token || encerrado) {
        setSituacao('sem_conexao');
        return;
      }
      setSituacao('conectando');
      socket = new WebSocket(enderecoDoSocket(), ['bearer', token]);

      socket.onopen = () => {
        tentativa = 0;
        setSituacao('ao_vivo');
        if (assinar) socket?.send(JSON.stringify({ tipo: 'assinar', chamadoId: assinar }));
      };

      socket.onmessage = (m) => {
        let bruto: unknown;
        try {
          bruto = JSON.parse(String(m.data));
        } catch {
          return;
        }
        // 'conectado' e 'pong' não são eventos de atendimento: o parse os descarta.
        const analise = eventoWs.safeParse(bruto);
        if (analise.success) retorno.current(analise.data);
      };

      socket.onclose = (e) => {
        socket = null;
        if (encerrado) return;
        setSituacao('sem_conexao');
        // 4401: token vencido ou acesso alterado. Reconectar com o mesmo token só
        // bateria na mesma porta; a próxima chamada à API leva a pessoa ao login.
        if (e.code === 4401) return;
        const atraso = Math.min(30_000, 1000 * 2 ** tentativa);
        tentativa += 1;
        espera = setTimeout(conectar, atraso);
      };
    };

    conectar();
    return () => {
      encerrado = true;
      if (espera) clearTimeout(espera);
      socket?.close();
    };
  }, [assinar]);

  return situacao;
}
