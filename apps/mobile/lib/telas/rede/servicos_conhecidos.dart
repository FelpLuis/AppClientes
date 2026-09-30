import 'package:flutter/material.dart';
import 'package:simple_icons/simple_icons.dart';

/// Um app da tela "Caiu para todo mundo?", com o que só o app sabe dele: o logo, a
/// cor da marca e a página de reclamações no Downdetector.
///
/// O STATUS vem da API (`/services/status`, casado pelo `id`). Os links ficam aqui, e
/// não na API, de propósito: a tela precisa levar às reclamações justamente quando
/// alguma coisa está fora do ar — inclusive a nossa API.
class ServicoConhecido {
  const ServicoConhecido(this.id, this.nome, this.icone, this.cor, this.caminho);

  final String id;
  final String nome;
  final IconData icone;
  final Color cor;

  /// O trecho depois de `/fora-do-ar/`, como está no próprio site.
  final String caminho;

  Uri get reclamacoes => Uri.parse('$siteDoDowndetector' 'fora-do-ar/$caminho/');
}

const siteDoDowndetector = 'https://downdetector.com.br/';

/// Na ordem da tela (e do catálogo da API): os mais usados primeiro.
///
/// Caminhos de WhatsApp, Instagram, YouTube, Netflix, Google e TikTok conferidos na
/// página inicial do Downdetector em 24/09/2026.
/// TODO(conferir): Facebook, Discord, Steam e Epic Games seguem o padrão do site
/// (`/fora-do-ar/<nome>/`), mas não foram abertos — o site pede verificação
/// anti-robô a leitura automática. Confira tocando no app.
const servicosConhecidos = <ServicoConhecido>[
  ServicoConhecido('whatsapp', 'WhatsApp', SimpleIcons.whatsapp, SimpleIconColors.whatsapp, 'whatsapp'),
  ServicoConhecido('instagram', 'Instagram', SimpleIcons.instagram, SimpleIconColors.instagram, 'instagram'),
  ServicoConhecido('youtube', 'YouTube', SimpleIcons.youtube, SimpleIconColors.youtube, 'youtube'),
  ServicoConhecido('netflix', 'Netflix', SimpleIcons.netflix, SimpleIconColors.netflix, 'netflix'),
  ServicoConhecido('google', 'Google', SimpleIcons.google, SimpleIconColors.google, 'google'),
  ServicoConhecido('facebook', 'Facebook', SimpleIcons.facebook, SimpleIconColors.facebook, 'facebook'),
  ServicoConhecido('tiktok', 'TikTok', SimpleIcons.tiktok, Color(0xFF111111), 'tiktok'),
  ServicoConhecido('discord', 'Discord', SimpleIcons.discord, SimpleIconColors.discord, 'discord'),
  ServicoConhecido('epicgames', 'Epic Games / Fortnite', SimpleIcons.epicgames, Color(0xFF2A2A2A), 'fortnite'),
  ServicoConhecido('steam', 'Steam', SimpleIcons.steam, Color(0xFF1B2838), 'steam'),
];

ServicoConhecido? servicoConhecido(String id) {
  for (final s in servicosConhecidos) {
    if (s.id == id) return s;
  }
  return null;
}
