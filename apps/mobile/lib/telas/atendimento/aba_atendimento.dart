import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../dados/contratos.g.dart';
import '../../estado/chamados_estado.dart';
import '../../estado/sessao_estado.dart';
import '../../nucleo/formatos.dart';
import '../../nucleo/tema.dart';
import '../comum/widgets.dart';
import '../conversa/tela_conversa.dart';
import '../ferramentas/tela_autoatendimento.dart';
import '../rede/tela_servicos.dart';
import 'assuntos.dart';
import 'tela_nova_conversa.dart';

/// Aba "Atendimento": o chat com a UpDown.
///
/// Toda conversa começada aqui entra na fila do console, no departamento do assunto
/// escolhido, e aparece para o atendente na hora (WebSocket). As respostas voltam
/// pelo mesmo caminho — o selo da aba acende com o app aberto em qualquer tela.
class AbaAtendimento extends StatelessWidget {
  const AbaAtendimento({super.key});

  void _novaConversa(BuildContext context) => Navigator.of(context).push(
        MaterialPageRoute<void>(builder: (_) => const TelaNovaConversa()),
      );

  @override
  Widget build(BuildContext context) {
    final estado = context.watch<ChamadosEstado>();
    final abertos = estado.abertos;
    final encerrados = estado.encerrados;
    final vazio = abertos.isEmpty && encerrados.isEmpty;

    final empresa = context.watch<SessaoEstado>().ehEmpresa;

    return RefreshIndicator(
      onRefresh: estado.carregar,
      child: ListView(
        padding: const EdgeInsets.only(bottom: 32),
        children: [
          CabecalhoDaAba(
            titulo: 'Atendimento',
            subtitulo: empresa
                ? 'Converse com a UpDown por aqui. Sua conta empresarial tem prioridade na fila.'
                : 'Converse com a UpDown por aqui. Respondemos na ordem de chegada.',
            rodape: empresa ? const SeloEmpresarial() : null,
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 20, 16, 0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (estado.erro != null) ...[
                  FaixaDeErro(mensagem: estado.erro!, aoTentar: estado.carregar),
                  const SizedBox(height: 16),
                ],
                if (vazio && estado.carregando)
                  const Padding(
                    padding: EdgeInsets.all(32),
                    child: Center(child: CircularProgressIndicator()),
                  )
                else if (vazio)
                  // Altura fixa: o EstadoVazio centraliza com rolagem própria, e dentro
                  // de uma ListView ele receberia altura infinita.
                  SizedBox(
                    height: 400,
                    child: EstadoVazio(
                      icone: Icons.forum_outlined,
                      titulo: 'Nenhuma conversa ainda',
                      descricao: 'Escreva para a gente por aqui. Você acompanha a resposta '
                          'nesta tela, com o número de protocolo.',
                      acao: FilledButton.icon(
                        onPressed: () => _novaConversa(context),
                        icon: const Icon(Icons.add_comment_rounded),
                        label: const Text('Começar uma conversa'),
                      ),
                    ),
                  )
                else ...[
                  _FalarComAtendente(aoTocar: () => _novaConversa(context)),
                  const SizedBox(height: 22),
                  if (abertos.isNotEmpty) ...[
                    TituloDeSecao(
                        abertos.length == 1 ? 'Em andamento' : 'Em andamento (${abertos.length})'),
                    for (final c in abertos) _ItemDaConversa(chamado: c),
                    const SizedBox(height: 14),
                  ],
                  if (encerrados.isNotEmpty) ...[
                    const TituloDeSecao('Encerradas'),
                    for (final c in encerrados) _ItemDaConversa(chamado: c),
                    const SizedBox(height: 4),
                    Text(
                      'Mostramos as conversas dos últimos 90 dias.',
                      style: TextStyle(
                        fontSize: 11,
                        color: Theme.of(context).colorScheme.onSurfaceVariant,
                      ),
                    ),
                  ],
                ],
                const SizedBox(height: 22),
                // O "Suporte" do modelo: antes de esperar na fila, o que se resolve
                // sozinho em um minuto.
                GrupoDeMenu(
                  titulo: 'Resolva sem esperar',
                  itens: [
                    ItemDeMenu(
                      icone: Icons.power_settings_new_rounded,
                      cor: NocTokens.atalhoVerde,
                      titulo: 'Reiniciar meu aparelho',
                      aoTocar: () => _abrirAutoatendimento(context),
                    ),
                    ItemDeMenu(
                      icone: Icons.wifi_rounded,
                      cor: NocTokens.atalhoRoxo,
                      titulo: 'Alterar nome e senha do Wi-Fi',
                      aoTocar: () => _abrirAutoatendimento(context),
                    ),
                    ItemDeMenu(
                      icone: Icons.lock_open_rounded,
                      cor: NocTokens.atalhoLaranja,
                      titulo: 'Desbloquear o sinal',
                      aoTocar: () => _abrirAutoatendimento(context),
                    ),
                    ItemDeMenu(
                      icone: Icons.travel_explore_rounded,
                      cor: NocTokens.atalhoVermelho,
                      titulo: 'Caiu para todo mundo?',
                      subtitulo: 'Veja se WhatsApp, Instagram e outros estão no ar.',
                      aoTocar: () => Navigator.of(context).push(
                        MaterialPageRoute<void>(builder: (_) => const TelaServicos()),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  void _abrirAutoatendimento(BuildContext context) => Navigator.of(context).push(
        MaterialPageRoute<void>(builder: (_) => const TelaAutoatendimento()),
      );
}

/// O cartão de destaque do modelo: "Falar com um atendente — chat em tempo real".
///
/// Não diz "online agora": o app não sabe se há atendente no turno, e prometer
/// resposta imediata que não vem é pior que não prometer.
class _FalarComAtendente extends StatelessWidget {
  const _FalarComAtendente({required this.aoTocar});

  final VoidCallback aoTocar;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    return Semantics(
      button: true,
      label: 'Nova conversa. Falar com um atendente pelo chat.',
      excludeSemantics: true,
      child: CartaoTocavel(
        aoTocar: aoTocar,
        cor: cores.primaryContainer,
        borda: cores.primary.withValues(alpha: 0.25),
        child: Row(
          children: [
            CircleAvatar(
              radius: 24,
              backgroundColor: cores.primary,
              child: Icon(Icons.support_agent_rounded, color: cores.onPrimary, size: 26),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Falar com um atendente',
                    style: TextStyle(
                      fontWeight: FontWeight.w800,
                      fontSize: 15.5,
                      color: cores.onPrimaryContainer,
                    ),
                  ),
                  const SizedBox(height: 3),
                  Text(
                    'Chat com a UpDown, com fotos, vídeos e áudios.',
                    style: TextStyle(fontSize: 12.5, color: cores.onPrimaryContainer),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              decoration: BoxDecoration(
                color: cores.primary,
                borderRadius: BorderRadius.circular(999),
              ),
              child: Text(
                'Nova',
                style: TextStyle(color: cores.onPrimary, fontWeight: FontWeight.w700, fontSize: 13),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ItemDaConversa extends StatelessWidget {
  const _ItemDaConversa({required this.chamado});

  final Chamado chamado;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final assunto = assuntoDoCanal(chamado.canal);
    final fechado = chamado.status == StatusChamado.fechado;
    final temNovidade = chamado.naoLidas > 0;

    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Semantics(
        button: true,
        label: '${chamado.assunto ?? assunto.titulo}. ${rotuloDoStatus(chamado.status)}. '
            '${temNovidade ? '${chamado.naoLidas} mensagens novas.' : ''}',
        excludeSemantics: true,
        child: CartaoTocavel(
            aoTocar: () => Navigator.of(context).push(
              MaterialPageRoute<void>(builder: (_) => TelaConversa(chamado: chamado)),
            ),
            padding: const EdgeInsets.all(14),
            borda: temNovidade ? cores.primary : null,
              child: Row(
                children: [
                  IconeEmCaixa(
                    assunto.icone,
                    tamanho: 42,
                    cor: fechado ? cores.onSurfaceVariant : null,
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                chamado.assunto ?? assunto.titulo,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(fontWeight: FontWeight.w700),
                              ),
                            ),
                            const SizedBox(width: 8),
                            _SeloDoStatus(status: chamado.status),
                          ],
                        ),
                        if (chamado.ultimaMensagem != null) ...[
                          const SizedBox(height: 3),
                          Text(
                            chamado.ultimaMensagem!,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 13,
                              color: temNovidade ? cores.onSurface : cores.onSurfaceVariant,
                              fontWeight: temNovidade ? FontWeight.w600 : FontWeight.normal,
                            ),
                          ),
                        ],
                        const SizedBox(height: 3),
                        Text(
                          '${chamado.protocolo} · ${Formatos.quando(chamado.abertoEm)}',
                          style: TextStyle(fontSize: 11.5, color: cores.onSurfaceVariant),
                        ),
                      ],
                    ),
                  ),
                  if (temNovidade) ...[
                    const SizedBox(width: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                      decoration: BoxDecoration(
                        color: cores.primary,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        '${chamado.naoLidas}',
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 12,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                  ],
                ],
              ),
        ),
      ),
    );
  }
}

class _SeloDoStatus extends StatelessWidget {
  const _SeloDoStatus({required this.status});

  final StatusChamado status;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final (fundo, texto) = switch (status) {
      StatusChamado.emAtendimento => (NocTokens.sucesso.withValues(alpha: 0.15), NocTokens.sucesso),
      StatusChamado.aguardandoCliente => (NocTokens.atencaoBg, NocTokens.atencao),
      StatusChamado.aberto => (cores.primaryContainer, cores.onPrimaryContainer),
      StatusChamado.fechado => (cores.surfaceContainerHighest, cores.onSurfaceVariant),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(color: fundo, borderRadius: BorderRadius.circular(999)),
      child: Text(
        rotuloDoStatus(status),
        style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: texto),
      ),
    );
  }
}
