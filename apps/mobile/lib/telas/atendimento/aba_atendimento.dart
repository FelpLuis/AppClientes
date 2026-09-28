import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../dados/contratos.g.dart';
import '../../estado/chamados_estado.dart';
import '../../estado/sessao_estado.dart';
import '../../nucleo/formatos.dart';
import '../../nucleo/tema.dart';
import '../comum/widgets.dart';
import '../conversa/tela_conversa.dart';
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

    return Scaffold(
      floatingActionButton: vazio
          ? null
          : FloatingActionButton.extended(
              onPressed: () => _novaConversa(context),
              icon: const Icon(Icons.add_comment_rounded),
              label: const Text('Nova conversa'),
            ),
      body: RefreshIndicator(
        onRefresh: estado.carregar,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
          children: [
            const _Cabecalho(),
            const SizedBox(height: 16),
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
              // Altura fixa: o EstadoVazio centraliza com rolagem própria, e dentro de
              // uma ListView ele receberia altura infinita.
              SizedBox(
                height: 440,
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
              if (abertos.isNotEmpty) ...[
                _Titulo(abertos.length == 1 ? 'Em andamento' : 'Em andamento (${abertos.length})'),
                for (final c in abertos) _ItemDaConversa(chamado: c),
                const SizedBox(height: 16),
              ],
              if (encerrados.isNotEmpty) ...[
                const _Titulo('Encerradas'),
                for (final c in encerrados) _ItemDaConversa(chamado: c),
                const SizedBox(height: 8),
                Text(
                  'Mostramos as conversas dos últimos 90 dias.',
                  style: TextStyle(
                    fontSize: 11,
                    color: Theme.of(context).colorScheme.onSurfaceVariant,
                  ),
                ),
              ],
            ],
          ],
        ),
      ),
    );
  }
}

class _Cabecalho extends StatelessWidget {
  const _Cabecalho();

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final empresa = context.watch<SessaoEstado>().ehEmpresa;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Atendimento',
          style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 4),
        Text(
          empresa
              ? 'Converse com a UpDown por aqui. Sua conta empresarial tem prioridade na fila.'
              : 'Converse com a UpDown por aqui. Respondemos na ordem de chegada.',
          style: TextStyle(color: cores.onSurfaceVariant, height: 1.4),
        ),
        if (empresa) ...[
          const SizedBox(height: 10),
          const SeloEmpresarial(),
        ],
      ],
    );
  }
}

class _Titulo extends StatelessWidget {
  const _Titulo(this.texto);

  final String texto;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Text(
          texto,
          style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
        ),
      );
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
      padding: const EdgeInsets.only(bottom: 8),
      child: Semantics(
        button: true,
        label: '${chamado.assunto ?? assunto.titulo}. ${rotuloDoStatus(chamado.status)}. '
            '${temNovidade ? '${chamado.naoLidas} mensagens novas.' : ''}',
        excludeSemantics: true,
        child: Material(
          color: cores.surface,
          borderRadius: BorderRadius.circular(14),
          child: InkWell(
            borderRadius: BorderRadius.circular(14),
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute<void>(builder: (_) => TelaConversa(chamado: chamado)),
            ),
            child: Container(
              constraints: const BoxConstraints(minHeight: NocTokens.alvoMinimo),
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: temNovidade ? cores.primary : cores.outline),
              ),
              child: Row(
                children: [
                  Container(
                    width: 40,
                    height: 40,
                    decoration: BoxDecoration(
                      color: fechado ? cores.surfaceContainerHighest : cores.primaryContainer,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Icon(
                      assunto.icone,
                      size: 20,
                      color: fechado ? cores.onSurfaceVariant : cores.onPrimaryContainer,
                    ),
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
