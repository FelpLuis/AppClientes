import type { ConexaoAtualDoAparelho } from '@updown/contracts';

/**
 * O app relê a cada 20 s, e cada leitura traz velocidade e local novos: o atendente
 * quer ver todas. O piso de 15 s (abaixo dos 20, para a folga de um envio atrasado)
 * só segura o app que reabre a conversa várias vezes seguidas.
 */
export const INTERVALO_DE_RENOVACAO_MS = 15_000;

/**
 * A leitura de 20 s vai ao NOC? Vai quando a conexão mudou (tipo, rede, operadora,
 * se é a rede da UpDown) — essa vai sempre, na hora — ou quando a última ida passou
 * de 15 s.
 */
export function deveEncaminharConexao(
  anterior: (ConexaoAtualDoAparelho & { encaminhadaEm?: string | null }) | null,
  atual: ConexaoAtualDoAparelho,
  agoraMs: number,
): boolean {
  if (!anterior?.encaminhadaEm) return true;
  const mudou =
    anterior.conexao !== atual.conexao ||
    anterior.redeWifi !== atual.redeWifi ||
    anterior.operadora !== atual.operadora ||
    anterior.naRedeDaUpdown !== atual.naRedeDaUpdown;
  if (mudou) return true;
  const ultima = Date.parse(anterior.encaminhadaEm);
  return !Number.isFinite(ultima) || agoraMs - ultima >= INTERVALO_DE_RENOVACAO_MS;
}
