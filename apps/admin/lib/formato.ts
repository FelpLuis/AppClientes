export function hora(iso: string): string {
  return new Date(iso).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Sao_Paulo',
  });
}

export function dataEHora(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZone: 'America/Sao_Paulo',
  });
}

/** "há 12 min" — o atendente pensa em quanto o cliente está esperando. */
export function esperandoHa(segundos: number): string {
  if (segundos < 60) return 'agora';
  const min = Math.floor(segundos / 60);
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  return `há ${Math.floor(h / 24)} d`;
}

export const ROTULO_CANAL: Record<string, string> = {
  vendas: 'Vendas',
  indicacoes: 'Indicações',
  suporte: 'Suporte',
  financeiro: 'Financeiro',
  sac: 'SAC',
  cancelamento: 'Cancelamento',
};
