import { BlockList, isIP } from 'node:net';

/**
 * "Este pedido veio de dentro da rede da UpDown?"
 *
 * É o que separa, no cartão "Meu Wi-Fi" do app, "você está no Wi-Fi de casa" de
 * "você está num Wi-Fi, mas não é o nosso" — o vizinho, o trabalho, o 4G roteado
 * de outro celular. O aparelho sabe que está no Wi-Fi; só quem recebe o pedido sabe
 * de onde ele saiu.
 *
 * As faixas incluem o CGNAT e as redes internas, não só o bloco público: quem está
 * dentro da rede e fala com `api.updown.com.br` (que também está dentro) pode chegar
 * aqui com o endereço interno, sem passar por NAT nenhum.
 */
export class RedeDaUpdown {
  private readonly lista = new BlockList();
  readonly configurada: boolean;

  /** Lança erro com a faixa ruim — a config chama na partida, e a API não sobe. */
  constructor(cidrs: readonly string[]) {
    for (const cidr of cidrs) {
      const [endereco, prefixoTexto] = cidr.split('/');
      const tipo = isIP(endereco ?? '');
      const prefixo = Number(prefixoTexto);
      const maximo = tipo === 6 ? 128 : 32;
      if (!tipo || prefixoTexto === undefined || !Number.isInteger(prefixo) || prefixo < 0 || prefixo > maximo) {
        throw new Error(`faixa inválida: "${cidr}" (use o formato 190.111.108.0/22)`);
      }
      this.lista.addSubnet(endereco!, prefixo, tipo === 6 ? 'ipv6' : 'ipv4');
    }
    this.configurada = cidrs.length > 0;
  }

  /**
   * `null` quando não há faixa configurada: "não sei" não pode virar "não é a nossa
   * rede" — o cliente em casa leria que está no Wi-Fi errado.
   */
  contem(ip: string | undefined): boolean | null {
    if (!this.configurada) return null;
    if (!ip) return false;
    // O Express entrega IPv4 como `::ffff:190.111.110.20` quando o socket é dual-stack.
    const limpo = ip.startsWith('::ffff:') && isIP(ip.slice(7)) === 4 ? ip.slice(7) : ip;
    const tipo = isIP(limpo);
    if (!tipo) return false;
    return this.lista.check(limpo, tipo === 6 ? 'ipv6' : 'ipv4');
  }
}
