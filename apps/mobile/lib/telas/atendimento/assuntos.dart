import 'package:flutter/material.dart';

import '../../dados/contratos.g.dart';

/// Os assuntos que o cliente escolhe ao começar uma conversa.
///
/// Cada um é um departamento (`tickets.channel`) — é ele que decide em qual fila do
/// console a conversa cai e qual atendente a vê (§6.2). O cliente não precisa saber
/// o nome do departamento; ele escolhe pelo problema.
class Assunto {
  const Assunto({
    required this.canal,
    required this.titulo,
    required this.descricao,
    required this.icone,
    required this.pergunta,
    required this.exemplo,
  });

  final Canal canal;
  final String titulo;
  final String descricao;
  final IconData icone;

  /// O que a tela pergunta no campo da primeira mensagem.
  final String pergunta;
  final String exemplo;
}

/// Na ordem do que mais chega ao provedor. Indique e ganhe fica de fora: ele tem tela
/// própria no Perfil, e conversa ali só atrasaria quem quer o link.
const assuntos = <Assunto>[
  Assunto(
    canal: Canal.suporte,
    titulo: 'Minha internet',
    descricao: 'Lenta, caindo ou sem sinal',
    icone: Icons.wifi_off_rounded,
    pergunta: 'O que está acontecendo com a sua internet?',
    exemplo: 'Ex.: desde ontem à noite a internet cai toda hora no quarto.',
  ),
  Assunto(
    canal: Canal.financeiro,
    titulo: 'Financeiro',
    descricao: 'Fatura, pagamento, valor cobrado',
    icone: Icons.receipt_long_rounded,
    pergunta: 'Qual é a sua dúvida sobre a fatura?',
    exemplo: 'Ex.: paguei ontem e a fatura ainda aparece em aberto.',
  ),
  Assunto(
    canal: Canal.vendas,
    titulo: 'Mudar de plano',
    descricao: 'Mais velocidade, mudança de endereço',
    icone: Icons.speed_rounded,
    pergunta: 'O que você gostaria de mudar?',
    exemplo: 'Ex.: quero saber quanto fica o plano de 800 mega.',
  ),
  Assunto(
    canal: Canal.sac,
    titulo: 'Elogio, sugestão ou reclamação',
    descricao: 'Fale com a diretoria',
    icone: Icons.campaign_rounded,
    pergunta: 'Conte para a gente.',
    exemplo: 'Ex.: o técnico que veio hoje foi muito atencioso.',
  ),
  Assunto(
    canal: Canal.cancelamento,
    titulo: 'Cancelar o serviço',
    descricao: 'Antes, conte o que aconteceu',
    icone: Icons.logout_rounded,
    pergunta: 'Quer acrescentar alguma coisa?',
    exemplo: 'Opcional.',
  ),
];

Assunto assuntoDoCanal(Canal canal) => assuntos.firstWhere(
      (a) => a.canal == canal,
      orElse: () => const Assunto(
        canal: Canal.indicacoes,
        titulo: 'Indique e ganhe',
        descricao: '',
        icone: Icons.card_giftcard_rounded,
        pergunta: 'Como podemos ajudar?',
        exemplo: '',
      ),
    );

/// Texto da situação para o cliente, sem o vocabulário do console.
String rotuloDoStatus(StatusChamado status) => switch (status) {
      StatusChamado.aberto => 'Na fila',
      StatusChamado.emAtendimento => 'Em atendimento',
      StatusChamado.aguardandoCliente => 'Esperando você',
      StatusChamado.fechado => 'Encerrada',
    };
