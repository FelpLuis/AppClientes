import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../dados/contratos.g.dart';
import '../../estado/servicos_estado.dart';
import '../../nucleo/formatos.dart';
import '../../nucleo/tema.dart';
import '../comum/widgets.dart';
import 'servicos_conhecidos.dart';

/// "Caiu para todo mundo?" — o status dos apps mais usados (§ Downdetector do plano).
///
/// O status é verificado pelo servidor da UpDown a cada minuto, de dentro da nossa
/// rede, ou lido da página oficial do serviço. As RECLAMAÇÕES ficam no Downdetector,
/// aberto no navegador do sistema (nunca em WebView, §11): o site não tem API
/// gratuita e não deixa ser lido por robô.
class TelaServicos extends StatefulWidget {
  const TelaServicos({super.key});

  @override
  State<TelaServicos> createState() => _TelaServicosState();
}

class _TelaServicosState extends State<TelaServicos> {
  Timer? _relogio;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => context.read<ServicosEstado>().carregar());
    // O servidor verifica a cada minuto; a tela aberta acompanha no mesmo ritmo.
    _relogio = Timer.periodic(const Duration(seconds: 60), (_) {
      if (mounted) context.read<ServicosEstado>().carregar();
    });
  }

  @override
  void dispose() {
    _relogio?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final estado = context.watch<ServicosEstado>();
    final cores = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Caiu para todo mundo?')),
      body: RefreshIndicator(
        onRefresh: estado.carregar,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
          children: [
            _Resumo(estado: estado),
            const SizedBox(height: 22),
            const TituloDeSecao('Status dos principais serviços'),
            CartaoTocavel(
              padding: EdgeInsets.zero,
              child: Column(
                children: [
                  for (final (i, s) in servicosConhecidos.indexed) ...[
                    if (i > 0) const Divider(indent: 70),
                    _LinhaDoServico(servico: s, status: estado.statusDe(s.id)),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 16),
            FilledButton.tonalIcon(
              onPressed: () => abrirNoNavegador(context, Uri.parse(siteDoDowndetector)),
              icon: const Icon(Icons.forum_rounded, size: 18),
              label: const Text('Ver reclamações no Downdetector'),
            ),
            const SizedBox(height: 18),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(Icons.info_outline_rounded, size: 15, color: cores.onSurfaceVariant),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    '"Respondendo" quer dizer que o servidor da UpDown chamou o app no último '
                    'minuto, de dentro da nossa rede, e ele respondeu. Discord e Epic Games vêm '
                    'da página oficial deles. O Downdetector mede outra coisa, as reclamações de '
                    'outros usuários, e pode mostrar alerta mesmo com o app respondendo.',
                    style: TextStyle(fontSize: 11.5, height: 1.45, color: cores.onSurfaceVariant),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// Site de fora sempre no navegador do sistema, nunca em WebView (§11).
Future<void> abrirNoNavegador(BuildContext context, Uri endereco) async {
  final ok = await launchUrl(endereco, mode: LaunchMode.externalApplication).catchError((_) => false);
  if (!ok && context.mounted) {
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Não consegui abrir o navegador deste aparelho.')),
    );
  }
}

/// Rótulo, cor e ícone de cada situação — o mesmo em toda tela que mostra status.
({String rotulo, Color cor, IconData icone}) visualDaSituacao(
  StatusDeServicoSituacao? situacao,
  ColorScheme cores,
) {
  final escuro = cores.brightness == Brightness.dark;
  return switch (situacao) {
    // "Respondendo", e não "Online": a checagem prova que o app respondeu à nossa rede,
    // não que ninguém está com problema. O Downdetector, que conta reclamações, pode
    // estar amarelo ao mesmo tempo — e o app não pode afirmar o contrário.
    StatusDeServicoSituacao.online => (
        rotulo: 'Respondendo',
        cor: NocTokens.sucesso,
        icone: Icons.check_circle_rounded,
      ),
    StatusDeServicoSituacao.instavel => (
        rotulo: 'Instável',
        cor: escuro ? const Color(0xFFF59E0B) : NocTokens.atencao,
        icone: Icons.warning_amber_rounded,
      ),
    StatusDeServicoSituacao.fora => (
        rotulo: 'Fora do ar',
        cor: escuro ? NocTokens.danger500 : NocTokens.dangerTextLight,
        icone: Icons.error_rounded,
      ),
    StatusDeServicoSituacao.semDados || null => (
        rotulo: 'Sem dados',
        cor: cores.onSurfaceVariant,
        icone: Icons.help_outline_rounded,
      ),
  };
}

/// O cartão do topo: a resposta curta, antes da lista.
class _Resumo extends StatelessWidget {
  const _Resumo({required this.estado});

  final ServicosEstado estado;

  @override
  Widget build(BuildContext context) {
    final painel = estado.painel;
    final problemas = estado.comProblema;
    final fora = problemas.where((s) => s.situacao == StatusDeServicoSituacao.fora).toList();

    final (List<Color> degrade, IconData icone, String titulo, String texto) = switch (null) {
      _ when painel == null && estado.carregando => (
          const [NocTokens.navyTopo, NocTokens.navyBase],
          Icons.radar_rounded,
          'Verificando os apps…',
          'Um instante: consultando o último minuto.',
        ),
      _ when painel == null || painel.atualizadoEm == null => (
          const [NocTokens.navyTopo, NocTokens.navyBase],
          Icons.travel_explore_rounded,
          'Status indisponível agora',
          estado.erro ??
              'Ainda não temos verificação recente. As reclamações continuam no Downdetector, '
                  'tocando em cada app.',
        ),
      _ when painel.checagemComProblema => (
          const [Color(0xFF3A4556), Color(0xFF55627A)],
          Icons.cloud_off_rounded,
          'Não conseguimos verificar agora',
          'A última verificação falhou em quase tudo ao mesmo tempo — sinal de problema do '
              'nosso lado, não dos apps. Tentamos de novo a cada minuto.',
        ),
      _ when fora.isNotEmpty => (
          const [Color(0xFF9F1239), Color(0xFFE11D48)],
          Icons.error_rounded,
          fora.length == 1 ? '${fora.first.nome} está fora do ar' : '${fora.length} apps fora do ar',
          'O problema é do app, não da sua internet. Veja os detalhes tocando nele.',
        ),
      _ when problemas.isNotEmpty => (
          const [Color(0xFF92400E), Color(0xFFD97706)],
          Icons.warning_amber_rounded,
          problemas.length == 1
              ? '${problemas.first.nome} com instabilidade'
              : '${problemas.length} apps com instabilidade',
          'Pode demorar ou falhar de vez em quando. Se os outros funcionam, sua internet está ok.',
        ),
      _ => (
          const [Color(0xFF065F46), Color(0xFF10B981)],
          Icons.verified_rounded,
          'Todos respondendo',
          'Os apps mais usados responderam à rede da UpDown no último minuto. Se algo não '
              'abre, veja as reclamações de outros usuários no Downdetector ou "Resolver sozinho".',
        ),
    };

    return Semantics(
      liveRegion: true,
      container: true,
      child: Container(
        padding: const EdgeInsets.all(18),
        decoration: BoxDecoration(
          gradient: LinearGradient(colors: degrade, begin: Alignment.topLeft, end: Alignment.bottomRight),
          borderRadius: BorderRadius.circular(NocTokens.raio),
          boxShadow: [BoxShadow(color: degrade.last.withValues(alpha: 0.35), blurRadius: 18, offset: const Offset(0, 6))],
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              width: 52,
              height: 52,
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.18),
                shape: BoxShape.circle,
              ),
              child: Icon(icone, color: Colors.white, size: 30),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    titulo,
                    style: const TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w800),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    texto,
                    style: TextStyle(color: Colors.white.withValues(alpha: 0.9), fontSize: 13, height: 1.4),
                  ),
                  if (painel?.atualizadoEm != null) ...[
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Icon(Icons.schedule_rounded, size: 14, color: Colors.white.withValues(alpha: 0.8)),
                        const SizedBox(width: 5),
                        Text(
                          'Verificado ${Formatos.quando(painel!.atualizadoEm!).toLowerCase()}',
                          style: TextStyle(color: Colors.white.withValues(alpha: 0.85), fontSize: 12),
                        ),
                      ],
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _LinhaDoServico extends StatelessWidget {
  const _LinhaDoServico({required this.servico, required this.status});

  final ServicoConhecido servico;
  final StatusDeServico? status;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final visual = visualDaSituacao(status?.situacao, cores);
    final linha = switch (status) {
      null => 'Toque para ver as reclamações',
      StatusDeServico(situacao: StatusDeServicoSituacao.online, :final latenciaMs?) =>
        'Respondeu em $latenciaMs ms à UpDown',
      StatusDeServico(situacao: StatusDeServicoSituacao.online) => 'Página oficial: sem problemas',
      StatusDeServico(:final detalhe) => detalhe ?? '',
    };

    return Semantics(
      button: true,
      label: '${servico.nome}: ${visual.rotulo}. $linha',
      excludeSemantics: true,
      child: InkWell(
        onTap: () => mostrarDetalheDoServico(context, servico, status),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(14, 12, 12, 12),
          child: Row(
            children: [
              LogoDoServico(servico: servico, tamanho: 42),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(servico.nome, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
                    const SizedBox(height: 2),
                    Text(
                      linha,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              SeloDoServico(situacao: status?.situacao),
            ],
          ),
        ),
      ),
    );
  }
}

/// O logo da marca num quadrado com a cor dela, em degradê e com um brilho — o ícone
/// "ativo" do app. A cor é da marca; quem diz o status é o selo ao lado.
class LogoDoServico extends StatelessWidget {
  const LogoDoServico({super.key, required this.servico, this.tamanho = 42});

  final ServicoConhecido servico;
  final double tamanho;

  @override
  Widget build(BuildContext context) {
    final cor = servico.cor;
    final clara = Color.lerp(cor, Colors.white, 0.28)!;
    return Container(
      width: tamanho,
      height: tamanho,
      decoration: BoxDecoration(
        gradient: LinearGradient(colors: [clara, cor], begin: Alignment.topLeft, end: Alignment.bottomRight),
        borderRadius: BorderRadius.circular(tamanho * 0.28),
        boxShadow: [BoxShadow(color: cor.withValues(alpha: 0.35), blurRadius: 8, offset: const Offset(0, 3))],
      ),
      child: Icon(servico.icone, color: Colors.white, size: tamanho * 0.52),
    );
  }
}

/// Pílula de status. Instável e fora do ar pulsam: é o que precisa de olho agora.
class SeloDoServico extends StatelessWidget {
  const SeloDoServico({super.key, required this.situacao});

  final StatusDeServicoSituacao? situacao;

  @override
  Widget build(BuildContext context) {
    final visual = visualDaSituacao(situacao, Theme.of(context).colorScheme);
    final alerta = situacao == StatusDeServicoSituacao.instavel || situacao == StatusDeServicoSituacao.fora;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: visual.cor.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          PontoDeStatus(cor: visual.cor, pulsando: alerta),
          const SizedBox(width: 6),
          Text(
            visual.rotulo,
            style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: visual.cor),
          ),
        ],
      ),
    );
  }
}

/// Ponto de status; pulsando, chama o olho sem gritar.
class PontoDeStatus extends StatefulWidget {
  const PontoDeStatus({super.key, required this.cor, this.pulsando = false, this.tamanho = 8});

  final Color cor;
  final bool pulsando;
  final double tamanho;

  @override
  State<PontoDeStatus> createState() => _PontoDeStatusState();
}

class _PontoDeStatusState extends State<PontoDeStatus> with SingleTickerProviderStateMixin {
  late final AnimationController _pulso = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1400),
  );

  @override
  void initState() {
    super.initState();
    _atualizar();
  }

  @override
  void didUpdateWidget(PontoDeStatus antigo) {
    super.didUpdateWidget(antigo);
    if (antigo.pulsando != widget.pulsando) _atualizar();
  }

  void _atualizar() {
    // Quem pediu menos movimento no sistema não recebe animação sem fim.
    final semMovimento = WidgetsBinding.instance.platformDispatcher.accessibilityFeatures.disableAnimations;
    if (widget.pulsando && !semMovimento) {
      _pulso.repeat();
    } else {
      _pulso
        ..stop()
        ..value = 0;
    }
  }

  @override
  void dispose() {
    _pulso.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = widget.tamanho;
    // O dobro só quando pulsa: a onda precisa de espaço, o ponto parado não.
    final lado = widget.pulsando ? t * 2 : t;
    return SizedBox(
      width: lado,
      height: lado,
      child: AnimatedBuilder(
        animation: _pulso,
        builder: (_, _) => Stack(
          alignment: Alignment.center,
          children: [
            if (widget.pulsando)
              Container(
                width: t * (1 + _pulso.value),
                height: t * (1 + _pulso.value),
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: widget.cor.withValues(alpha: 0.45 * (1 - _pulso.value)),
                ),
              ),
            Container(
              width: t,
              height: t,
              decoration: BoxDecoration(shape: BoxShape.circle, color: widget.cor),
            ),
          ],
        ),
      ),
    );
  }
}

/// A folha de um app: o porquê do status e o caminho para as reclamações.
Future<void> mostrarDetalheDoServico(
  BuildContext context,
  ServicoConhecido servico,
  StatusDeServico? status,
) {
  return showModalBottomSheet<void>(
    context: context,
    useSafeArea: true,
    isScrollControlled: true,
    builder: (contexto) {
      final cores = Theme.of(contexto).colorScheme;
      final fonte = switch (status?.fonte) {
        StatusDeServicoFonte.oficial => 'Informado pela página oficial de status do ${servico.nome}.',
        StatusDeServicoFonte.checagem => 'Verificado pelo servidor da UpDown, de dentro da nossa rede.',
        null => 'Sem verificação recente do nosso lado.',
      };
      return Padding(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                LogoDoServico(servico: servico, tamanho: 56),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(servico.nome, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 19)),
                      const SizedBox(height: 6),
                      SeloDoServico(situacao: status?.situacao),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 18),
            if (status?.detalhe != null) ...[
              Text(status!.detalhe!, style: const TextStyle(fontSize: 15, height: 1.45)),
              const SizedBox(height: 8),
            ],
            Text(fonte, style: TextStyle(fontSize: 13, height: 1.4, color: cores.onSurfaceVariant)),
            if (status?.verificadoEm != null) ...[
              const SizedBox(height: 4),
              Text(
                'Verificado ${Formatos.quando(status!.verificadoEm!).toLowerCase()}.',
                style: TextStyle(fontSize: 13, color: cores.onSurfaceVariant),
              ),
            ],
            if (status?.situacao == StatusDeServicoSituacao.online) ...[
              const SizedBox(height: 12),
              Text(
                'Respondendo não garante que está tudo bem para todo mundo. Se muita gente está '
                'reclamando, o Downdetector mostra.',
                style: TextStyle(fontSize: 13, height: 1.4, color: cores.onSurfaceVariant),
              ),
            ],
            const SizedBox(height: 20),
            FilledButton.icon(
              onPressed: () => abrirNoNavegador(contexto, servico.reclamacoes),
              icon: const Icon(Icons.forum_rounded),
              label: const Text('Ver reclamações no Downdetector'),
            ),
            const SizedBox(height: 8),
            Text(
              'Abre o site do Downdetector no seu navegador, com o que outros usuários estão relatando.',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 11.5, color: cores.onSurfaceVariant),
            ),
          ],
        ),
      );
    },
  );
}
