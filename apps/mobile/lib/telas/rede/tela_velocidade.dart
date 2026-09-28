import 'dart:math';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../dados/api.dart';
import '../../dados/contratos.g.dart';
import '../../dados/erros.dart';
import '../../dados/medidor_de_velocidade.dart';
import '../../estado/conexao_estado.dart';
import '../../estado/velocidade_estado.dart';
import '../../nucleo/formatos.dart';
import '../../nucleo/tema.dart';
import '../comum/widgets.dart';
import '../ferramentas/tela_autoatendimento.dart';

/// Teste de velocidade.
///
/// Começa sozinho ao abrir: quem tocou em "medir" quer o número, não outro botão.
/// E o resultado vem sempre ao lado do contratado, porque "287 Mbps" sozinho não diz
/// ao cliente se ele está bem servido ou não.
class TelaVelocidade extends StatefulWidget {
  const TelaVelocidade({super.key, this.medidor});

  /// Para teste: um medidor com durações curtas.
  final MedidorDeVelocidade? medidor;

  @override
  State<TelaVelocidade> createState() => _TelaVelocidadeState();
}

class _TelaVelocidadeState extends State<TelaVelocidade> {
  MedidorDeVelocidade? _medidor;
  ProgressoDoTeste? _progresso;
  ResultadoDoTeste? _resultado;
  String? _erro;

  /// De onde sai a velocidade contratada. Sem ele a tela mede igual, só não compara.
  ContratoDoCliente? _contrato;

  bool get _medindo => _medidor != null;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _carregarContrato();
      _medir();
    });
  }

  @override
  void dispose() {
    // Sair da tela para o teste: senão ele continua gastando a banda do cliente
    // em segundo plano, justamente quando a internet já está ruim.
    _medidor?.cancelar();
    super.dispose();
  }

  Future<void> _carregarContrato() async {
    try {
      final contratos = await context.read<Api>().contratos();
      if (!mounted) return;
      setState(() => _contrato =
          contratos.where((c) => c.status == StatusContrato.ativo).firstOrNull ?? contratos.firstOrNull);
    } on ErroDaApi {
      // A comparação com o plano é complemento: a medida continua valendo sem ela.
    }
  }

  Future<void> _medir() async {
    if (_medindo) return;
    final medidor = widget.medidor ?? MedidorDeVelocidade(context.read<Api>());
    final velocidade = context.read<VelocidadeEstado>();
    setState(() {
      _medidor = medidor;
      _resultado = null;
      _erro = null;
      _progresso = const ProgressoDoTeste(fase: FaseDoTeste.ping);
    });

    try {
      final resultado = await medidor.medir((p) {
        if (mounted) setState(() => _progresso = p);
      });
      if (!mounted) return;
      if (resultado != null) await velocidade.guardar(resultado);
      if (!mounted) return;
      setState(() => _resultado = resultado);
    } on ErroDaApi catch (e) {
      if (!mounted) return;
      setState(() => _erro = e.semRede
          ? 'A conexão caiu durante o teste. Confira se a internet voltou e tente de novo.'
          : e.mensagem);
    } finally {
      if (mounted) setState(() => _medidor = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final contrato = _contrato;
    final cores = Theme.of(context).colorScheme;
    final resultado = _resultado;
    final p = _progresso;

    final contratadoDown = contrato?.velocidadeDownMbps ?? 0;
    final contratadoUp = contrato?.velocidadeUpMbps ?? 0;

    final (rotulo, numero) = switch (p?.fase) {
      FaseDoTeste.ping => ('Medindo o tempo de resposta', null),
      FaseDoTeste.download => ('Medindo o download', p!.mbpsAgora),
      FaseDoTeste.upload => ('Medindo o upload', p!.mbpsAgora),
      _ when resultado != null => ('Download', resultado.downloadMbps),
      _ => ('Pronto para medir', null),
    };
    final escala = _escala(max(contratadoDown, contratadoUp).toDouble(), numero ?? 0);

    return Scaffold(
      appBar: AppBar(title: const Text('Teste de velocidade')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
        children: [
          Semantics(
            liveRegion: true,
            label: numero == null ? rotulo : '$rotulo: ${_mbps(numero)} megabits por segundo',
            excludeSemantics: true,
            child: SizedBox(
              height: 220,
              child: CustomPaint(
                painter: _Mostrador(
                  fracao: numero == null ? 0 : min(1, numero / escala),
                  progressoDaFase: _medindo ? (p?.fracao ?? 0) : 0,
                  cor: cores.primary,
                  trilho: cores.surfaceContainerHighest,
                ),
                child: Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const SizedBox(height: 24),
                      Text(
                        numero == null ? (p?.pingMs != null ? '${p!.pingMs} ms' : '—') : _mbps(numero),
                        style: const TextStyle(fontSize: 44, fontWeight: FontWeight.w800, height: 1),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        numero == null ? '' : 'Mbps',
                        style: TextStyle(fontSize: 14, color: cores.onSurfaceVariant),
                      ),
                      const SizedBox(height: 6),
                      Text(rotulo, style: const TextStyle(fontWeight: FontWeight.w700)),
                    ],
                  ),
                ),
              ),
            ),
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: _Medida(
                  icone: Icons.timer_outlined,
                  rotulo: 'Resposta',
                  valor: resultado?.pingMs ?? p?.pingMs,
                  unidade: 'ms',
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _Medida(
                  icone: Icons.arrow_downward_rounded,
                  rotulo: 'Download',
                  valor: resultado?.downloadMbps.round() ??
                      p?.downloadMbps?.round() ??
                      (p?.fase == FaseDoTeste.download ? p!.mbpsAgora.round() : null),
                  unidade: 'Mbps',
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _Medida(
                  icone: Icons.arrow_upward_rounded,
                  rotulo: 'Upload',
                  valor: resultado?.uploadMbps.round() ??
                      (p?.fase == FaseDoTeste.upload ? p!.mbpsAgora.round() : null),
                  unidade: 'Mbps',
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          const _AvisoForaDaRede(),
          if (_erro != null) ...[
            FaixaDeErro(mensagem: _erro!, aoTentar: _medir),
            const SizedBox(height: 16),
          ],
          if (resultado != null && contratadoDown > 0) ...[
            _Comparacao(
              resultado: resultado,
              contratadoDown: contratadoDown,
              contratadoUp: contratadoUp,
              plano: contrato!.plano,
            ),
            const SizedBox(height: 16),
          ],
          FilledButton.icon(
            onPressed: _medindo ? null : _medir,
            icon: const Icon(Icons.speed_rounded),
            label: Text(_medindo ? 'Medindo…' : 'Testar de novo'),
            style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(NocTokens.alvoMinimo)),
          ),
          const SizedBox(height: 16),
          Text(
            'Medido até o servidor da UpDown${resultado != null ? ' (${resultado.servidor})' : ''}, '
            'dentro da nossa rede. No 4G, o teste gasta dados do seu pacote do celular.',
            style: TextStyle(fontSize: 11.5, height: 1.4, color: cores.onSurfaceVariant),
          ),
        ],
      ),
    );
  }

  /// Fundo de escala "redondo" acima do contratado, para o ponteiro nunca bater no
  /// fim num plano de 300 Mega que mede 310.
  static double _escala(double contratado, double medido) {
    final base = max(max(contratado, medido) * 1.1, 50);
    for (final degrau in [50, 100, 200, 300, 500, 700, 1000, 2000]) {
      if (base <= degrau) return degrau.toDouble();
    }
    return base.toDouble();
  }

}

String _mbps(double valor) => valor >= 100 ? valor.round().toString() : valor.toStringAsFixed(1).replaceAll('.', ',');

class _Medida extends StatelessWidget {
  const _Medida({required this.icone, required this.rotulo, required this.valor, required this.unidade});

  final IconData icone;
  final String rotulo;
  final int? valor;
  final String unidade;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 10),
      decoration: BoxDecoration(
        color: cores.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: cores.outline),
      ),
      child: Column(
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icone, size: 14, color: cores.onSurfaceVariant),
              const SizedBox(width: 4),
              Text(rotulo, style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant)),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            valor == null ? '—' : '$valor',
            style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
          ),
          Text(unidade, style: TextStyle(fontSize: 11, color: cores.onSurfaceVariant)),
        ],
      ),
    );
  }
}

/// No 4G, ou num Wi-Fi que não é da UpDown, o teste mede outra internet. O número
/// ainda aparece — o cliente pediu — mas ao lado do contratado ele acusaria a UpDown
/// de entregar a velocidade do pacote de dados.
class _AvisoForaDaRede extends StatelessWidget {
  const _AvisoForaDaRede();

  @override
  Widget build(BuildContext context) {
    final conexao = context.watch<ConexaoEstado>();
    final texto = switch ((conexao.tipo, conexao.naRedeDaUpdown)) {
      (TipoDeConexao.movel, _) =>
        'Você está no 4G. Este teste mede o pacote de dados do celular, não a sua '
            'internet UpDown. Conecte no Wi-Fi de casa e teste de novo.',
      (_, false) => 'Você não está na rede da UpDown. Este teste mede a internet de onde '
          'você está agora, não a sua. Conecte no Wi-Fi de casa e teste de novo.',
      _ => null,
    };
    if (texto == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: NocTokens.atencaoBg,
          borderRadius: BorderRadius.circular(12),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Icon(Icons.signal_cellular_alt_rounded, size: 18, color: NocTokens.atencao),
            const SizedBox(width: 10),
            Expanded(child: Text(texto, style: const TextStyle(fontSize: 12.5, height: 1.4))),
          ],
        ),
      ),
    );
  }
}

/// Medido × contratado, com o que fazer quando não bate.
class _Comparacao extends StatelessWidget {
  const _Comparacao({
    required this.resultado,
    required this.contratadoDown,
    required this.contratadoUp,
    required this.plano,
  });

  final ResultadoDoTeste resultado;
  final int contratadoDown;
  final int contratadoUp;
  final String plano;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final fracao = resultado.downloadMbps / contratadoDown;
    final porcento = (fracao * 100).round();
    // TODO(negócio): a faixa "boa" é sugestão (80%). A Anatel fala em média mensal de
    // 80% e instantânea de 40% — mas medida no cabo, não no Wi-Fi.
    final bom = fracao >= 0.8;
    final cor = bom ? NocTokens.sucesso : (fracao >= 0.4 ? NocTokens.atencao : NocTokens.dangerTextLight);

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: cores.surface,
        borderRadius: BorderRadius.circular(NocTokens.raio),
        border: Border.all(color: cores.outline),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(bom ? Icons.check_circle_rounded : Icons.info_rounded, color: cor),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  bom ? 'A velocidade do seu plano está chegando' : 'Abaixo do que você contratou',
                  style: TextStyle(fontWeight: FontWeight.w800, color: cor),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            // Acima do plano acontece (folga do perfil de banda); "1370%" só confunde.
            fracao > 1.05
                ? '${resultado.downloadMbps.round()} Mega, acima dos $contratadoDown contratados · $plano'
                : '${resultado.downloadMbps.round()} de $contratadoDown Mega ($porcento%) · $plano',
            style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 8),
          ClipRRect(
            borderRadius: BorderRadius.circular(999),
            child: LinearProgressIndicator(
              value: min(1, fracao),
              minHeight: 8,
              color: cor,
              backgroundColor: cores.surfaceContainerHighest,
            ),
          ),
          if (!bom) ...[
            const SizedBox(height: 12),
            Text(
              'Antes de tudo: pelo Wi-Fi é normal medir menos. Paredes, distância e o próprio '
              'celular limitam — o plano chega inteiro no cabo. Teste perto do roteador, de '
              'preferência na rede de 5 GHz. Se continuar baixo, reiniciar o aparelho costuma resolver.',
              style: TextStyle(fontSize: 13, height: 1.45, color: cores.onSurfaceVariant),
            ),
            const SizedBox(height: 10),
            OutlinedButton.icon(
              onPressed: () => Navigator.of(context).push(
                MaterialPageRoute<void>(builder: (_) => const TelaAutoatendimento()),
              ),
              icon: const Icon(Icons.restart_alt_rounded, size: 18),
              label: const Text('Reiniciar o aparelho'),
            ),
          ],
          const SizedBox(height: 8),
          Text(
            'Medido ${Formatos.quando(resultado.medidoEm).toLowerCase()} · '
            'variação ${resultado.jitterMs} ms',
            style: TextStyle(fontSize: 11.5, color: cores.onSurfaceVariant),
          ),
        ],
      ),
    );
  }
}

/// O mostrador: arco de 240° com o valor medido, e um arco fino por fora com o
/// andamento da fase — para o cliente saber quanto falta sem olhar o relógio.
class _Mostrador extends CustomPainter {
  _Mostrador({
    required this.fracao,
    required this.progressoDaFase,
    required this.cor,
    required this.trilho,
  });

  final double fracao;
  final double progressoDaFase;
  final Color cor;
  final Color trilho;

  static const _inicio = pi * 5 / 6;
  static const _varredura = pi * 4 / 3;

  @override
  void paint(Canvas canvas, Size size) {
    final raio = min(size.width, size.height * 1.2) / 2 - 16;
    final centro = Offset(size.width / 2, size.height / 2 + 12);
    final area = Rect.fromCircle(center: centro, radius: raio);

    final base = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 14
      ..strokeCap = StrokeCap.round;

    canvas.drawArc(area, _inicio, _varredura, false, base..color = trilho);
    if (fracao > 0) {
      canvas.drawArc(area, _inicio, _varredura * fracao, false, base..color = cor);
    }
    if (progressoDaFase > 0) {
      final fino = Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 3
        ..strokeCap = StrokeCap.round
        ..color = cor.withValues(alpha: 0.35);
      canvas.drawArc(
        Rect.fromCircle(center: centro, radius: raio + 14),
        _inicio,
        _varredura * progressoDaFase,
        false,
        fino,
      );
    }
  }

  @override
  bool shouldRepaint(_Mostrador antigo) =>
      antigo.fracao != fracao || antigo.progressoDaFase != progressoDaFase || antigo.cor != cor;
}
