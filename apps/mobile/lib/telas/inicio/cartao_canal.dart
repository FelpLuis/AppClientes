import 'package:flutter/material.dart';

import '../../dados/contratos.g.dart';
import '../../nucleo/tema.dart';

/// Um dos seis botões grandes da home (§13.2).
///
/// Rótulo em linguagem de cliente, não de NOC: "Minha internet" e não "Diagnóstico de
/// camada física". Alvo bem acima dos 48 dp mínimos — a base de assinantes tem gente
/// idosa, e botão pequeno é o primeiro motivo de ligar para o 0800.
class CartaoDeCanal extends StatelessWidget {
  const CartaoDeCanal({
    super.key,
    required this.canal,
    required this.titulo,
    required this.descricao,
    required this.icone,
    required this.cor,
    required this.aoTocar,
    this.destaque = false,
  });

  final Canal canal;
  final String titulo;
  final String descricao;
  final IconData icone;
  final Color cor;
  final VoidCallback aoTocar;

  /// CNPJ em vendas e suporte entra com prioridade 1 — o cartão mostra isso.
  final bool destaque;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;

    return Semantics(
      button: true,
      label: '$titulo. $descricao',
      onTap: aoTocar,
      // O rótulo acima já diz título e descrição; sem excluir, o leitor repetiria
      // os mesmos textos uma segunda vez ao descer na árvore.
      excludeSemantics: true,
      child: Material(
        color: cores.surface,
        borderRadius: BorderRadius.circular(NocTokens.raio),
        child: InkWell(
          onTap: aoTocar,
          borderRadius: BorderRadius.circular(NocTokens.raio),
          child: Container(
            constraints: const BoxConstraints(minHeight: 116),
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(NocTokens.raio),
              border: Border.all(
                color: destaque ? cor.withValues(alpha: 0.5) : cores.outline,
                width: destaque ? 1.5 : 1,
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Row(
                  children: [
                    Container(
                      width: 40,
                      height: 40,
                      decoration: BoxDecoration(
                        color: cor.withValues(alpha: 0.14),
                        borderRadius: BorderRadius.circular(11),
                      ),
                      child: Icon(icone, color: cor, size: 21),
                    ),
                    if (destaque) ...[
                      const Spacer(),
                      Icon(Icons.bolt_rounded, size: 17, color: cor),
                    ],
                  ],
                ),
                const SizedBox(height: 10),
                Flexible(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        titulo,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
                      ),
                      const SizedBox(height: 2),
                      Flexible(
                        child: Text(
                          descricao,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 12,
                            height: 1.3,
                            color: cores.onSurfaceVariant,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Os seis canais, com o texto que o cliente lê.
class DefinicaoDeCanal {
  const DefinicaoDeCanal(this.canal, this.titulo, this.descricao, this.icone, this.cor);

  final Canal canal;
  final String titulo;
  final String descricao;
  final IconData icone;
  final Color cor;

  static const todos = <DefinicaoDeCanal>[
    DefinicaoDeCanal(
      Canal.suporte,
      'Minha internet',
      'Está lenta, caiu ou o aparelho está piscando',
      Icons.wifi_tethering_rounded,
      NocTokens.brandUp,
    ),
    DefinicaoDeCanal(
      Canal.financeiro,
      'Financeiro',
      'Segunda via, vencimento e pagamento',
      Icons.receipt_long_rounded,
      Color(0xFF12A150),
    ),
    DefinicaoDeCanal(
      Canal.vendas,
      'Mudar de plano',
      'Aumentar a velocidade ou contratar mais um ponto',
      Icons.trending_up_rounded,
      NocTokens.brandVivid,
    ),
    DefinicaoDeCanal(
      Canal.sac,
      'Fale com a diretoria',
      'Elogio, sugestão ou reclamação',
      Icons.campaign_rounded,
      NocTokens.brandPurple,
    ),
    DefinicaoDeCanal(
      Canal.indicacoes,
      'Indique e ganhe',
      'Indique um amigo e ganhe crédito na fatura',
      Icons.card_giftcard_rounded,
      Color(0xFFEA8C00),
    ),
    DefinicaoDeCanal(
      // Cancelamento não fica escondido: esconder gera reclamação em órgão de
      // defesa do consumidor. Ele abre um fluxo de retenção honesto.
      Canal.cancelamento,
      'Cancelar',
      'Quero encerrar meu contrato',
      Icons.logout_rounded,
      Color(0xFF7A8A99),
    ),
  ];
}
