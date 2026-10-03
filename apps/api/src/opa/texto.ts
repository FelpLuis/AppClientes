/**
 * Texto do Opa → texto do app. O Opa manda HTML simples (`<br>`, `<b>`, entidades);
 * a bolha do app mostra texto puro.
 */
const ENTIDADES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function textoDoOpa(html: string | null | undefined): string {
  if (!html) return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (inteira, nome: string) => {
      if (nome[0] === '#') {
        const codigo = nome[1]?.toLowerCase() === 'x' ? parseInt(nome.slice(2), 16) : parseInt(nome.slice(1), 10);
        return Number.isFinite(codigo) && codigo > 0 && codigo <= 0x10ffff ? String.fromCodePoint(codigo) : inteira;
      }
      return ENTIDADES[nome.toLowerCase()] ?? inteira;
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Nome do visitante no Opa: o atendente vê quem é e de qual chamado do app veio. */
export function nomeNoOpa(nome: string, protocolo: string): string {
  return `${nome.trim() || 'Cliente'} · App ${protocolo}`.slice(0, 120);
}

/** O que vai ao Opa por mensagem do cliente. Anexo ainda não atravessa: avisa. */
export function textoParaOpa(texto: string | null, anexos: number): string {
  const aviso =
    anexos > 0
      ? `📎 O cliente enviou ${anexos === 1 ? 'um anexo' : `${anexos} anexos`} pelo app (veja no console do app).`
      : '';
  return [texto?.trim() ?? '', aviso].filter(Boolean).join('\n\n');
}
