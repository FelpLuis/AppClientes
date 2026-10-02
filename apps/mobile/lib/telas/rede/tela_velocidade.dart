import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../dados/api.dart';
import '../../dados/contratos.g.dart';
import '../../dados/erros.dart';
import '../../dados/medidor_de_velocidade.dart';
import '../../estado/conexao_estado.dart';
import '../../estado/velocidade_estado.dart';
import '../../nucleo/ambiente.dart';
import '../../nucleo/formatos.dart';
import '../../nucleo/tema.dart';
import '../comum/widgets.dart';
import '../ferramentas/tela_autoatendimento.dart';

typedef FabricaDeMedidor = MedidorDeVelocidade Function({required bool variasConexoes});

/// Teste de velocidade, no formato do speedtest.net: o botão INICIAR, o ponteiro com
/// a mesma escala, ping/download/upload em cima, latência com a linha cheia, o
/// gráfico de cada fase, o provedor com o IP, o servidor e "várias/uma conexão".
///
/// O formato é o do site; a marca é a da UpDown. Logo e nome "Speedtest" são marcas
/// registradas da Ookla e só podem ser usados com autorização escrita dela — a tela
/// diz qual servidor mediu, não se apresenta como o produto deles.
///
/// O resultado vem também ao lado do contratado, porque "287 Mbps" sozinho não diz
/// ao cliente se ele está bem servido ou não.
class TelaVelocidade extends StatefulWidget {
  const TelaVelocidade({super.key, this.fabrica});

  /// Para teste: um medidor de mentira.
  final FabricaDeMedidor? fabrica;

  @override
  State<TelaVelocidade> createState() => _TelaVelocidadeState();
}

class _TelaVelocidadeState extends State<TelaVelocidade> {
  MedidorDeVelocidade? _medidor;
  ProgressoDoTeste? _progresso;
  ResultadoDoTeste? _resultado;
  String? _erro;
  String? _ip;
  bool _variasConexoes = true;

  /// De onde sai a velocidade contratada. Sem ele a tela mede igual, só não compara.
  ContratoDoCliente? _contrato;

  bool get _medindo => _medidor != null;

  MedidorDeVelocidade _criar({required bool variasConexoes}) =>
      (widget.fabrica ?? _fabricaPadrao)(variasConexoes: variasConexoes);

  static MedidorDeVelocidade _fabricaPadrao({required bool variasConexoes}) =>
      MedidorDeVelocidade(variasConexoes: variasConexoes);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _carregarContrato();
      _consultarIp();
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

  /// O site mostra o IP antes do teste; aqui também. Sem resposta, a linha fica sem ele.
  Future<void> _consultarIp() async {
    final ip = await _criar(variasConexoes: true).consultarIp();
    if (mounted && ip != null && _ip == null) setState(() => _ip = ip);
  }

  Future<void> _medir() async {
    if (_medindo) return;
    final medidor = _criar(variasConexoes: _variasConexoes);
    final velocidade = context.read<VelocidadeEstado>();
    HapticFeedback.lightImpact();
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
      setState(() {
        _resultado = resultado;
        _ip = resultado?.ip ?? _ip;
      });
    } on ErroDaApi catch (e) {
      if (!mounted) return;
      setState(() {
        _progresso = null;
        _erro = e.semRede
            ? 'A conexão caiu durante o teste. Confira se a internet voltou e tente de novo.'
            : e.mensagem;
      });
    } finally {
      if (mounted) setState(() => _medidor = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final base = nocTema(escuro: true);
    return Theme(
      data: base.copyWith(
        scaffoldBackgroundColor: _Cores.fundo,
        colorScheme: base.colorScheme.copyWith(
          surface: _Cores.painel,
          outline: _Cores.borda,
          onSurfaceVariant: _Cores.textoFraco,
          surfaceContainerHighest: _Cores.trilho,
        ),
        appBarTheme: base.appBarTheme.copyWith(backgroundColor: _Cores.fundo),
      ),
      child: Builder(builder: _corpo),
    );
  }

  Widget _corpo(BuildContext context) {
    final contrato = _contrato;
    final resultado = _resultado;
    final p = _progresso;
    final contratadoDown = contrato?.velocidadeDownMbps ?? 0;
    final contratadoUp = contrato?.velocidadeUpMbps ?? 0;
    final emFase = _medindo && p != null && p.fase != FaseDoTeste.concluido;

    return Scaffold(
      appBar: AppBar(title: const Text('Teste de velocidade')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
        children: [
          if (p != null || resultado != null) ...[
            _Placar(progresso: p, resultado: resultado, medindo: _medindo),
            const SizedBox(height: 12),
            _Latencias(progresso: p, resultado: resultado),
            const SizedBox(height: 8),
          ],
          // Depois do resultado o botão encolhe e o espaço também: o número é o que importa.
          SizedBox(
            height: emFase || resultado == null ? 320 : 190,
            child: Center(
              child: emFase
                  ? _Velocimetro(progresso: p)
                  : _BotaoIniciar(
                      aoTocar: _medir,
                      tamanho: resultado == null ? 196 : 150,
                    ),
            ),
          ),
          const SizedBox(height: 8),
          _Identificacao(ip: _ip),
          const SizedBox(height: 12),
          _SeletorDeConexoes(
            varias: _variasConexoes,
            aoMudar: _medindo ? null : (v) => setState(() => _variasConexoes = v),
          ),
          const SizedBox(height: 20),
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
          Text(
            'Medido no servidor Speedtest da UpDown em ${Ambiente.speedtestCidade}, dentro da '
            'nossa rede — o mesmo que aparece no speedtest.net. No 4G, o teste gasta dados '
            'do seu pacote do celular.',
            style: const TextStyle(fontSize: 11.5, height: 1.4, color: _Cores.textoFraco),
          ),
        ],
      ),
    );
  }
}

/// As cores do teste: fundo azul-noite, ciano no download e roxo no upload, como o
/// site. O ciano e o roxo são os da marca UpDown (`brandUp`, `brandPurple`).
class _Cores {
  static const fundo = Color(0xFF141526);
  static const painel = Color(0xFF1C1D33);
  static const borda = Color(0xFF2E3050);
  static const trilho = Color(0xFF26283F);
  static const textoFraco = Color(0xFFA3A5BD);
  static const download = NocTokens.brandUp;
  static const downloadEscuro = Color(0xFF1C6FE0);
  static const upload = NocTokens.brandPurple;
  static const uploadEscuro = Color(0xFF6A2BD9);
  static const ping = Color(0xFFFFD166);
}

/// Duas casas, com vírgula: "94,53". O site mostra duas casas; o cliente compara.
String _mbps(double valor) => valor.toStringAsFixed(2).replaceAll('.', ',');

/// PING · DOWNLOAD · UPLOAD, a faixa de cima do site. Depois do teste, cada
/// velocidade ganha o gráfico da sua fase embaixo.
class _Placar extends StatelessWidget {
  const _Placar({required this.progresso, required this.resultado, required this.medindo});

  final ProgressoDoTeste? progresso;
  final ResultadoDoTeste? resultado;
  final bool medindo;

  @override
  Widget build(BuildContext context) {
    final p = progresso;
    final r = resultado;
    final fase = medindo ? p?.fase : null;
    final ping = r?.pingMs ?? p?.pingMs;
    final down = r?.downloadMbps ?? p?.downloadMbps ?? (fase == FaseDoTeste.download ? p!.mbpsAgora : null);
    final up = r?.uploadMbps ?? (fase == FaseDoTeste.upload ? p!.mbpsAgora : null);

    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(
          child: _ColunaDoPlacar(
            titulo: 'PING',
            unidade: 'ms',
            icone: Icons.sync_alt_rounded,
            cor: _Cores.ping,
            valor: ping?.toString(),
            ativa: fase == FaseDoTeste.ping,
          ),
        ),
        Expanded(
          child: _ColunaDoPlacar(
            titulo: 'DOWNLOAD',
            unidade: 'Mbps',
            icone: Icons.arrow_downward_rounded,
            cor: _Cores.download,
            valor: down == null ? null : _mbps(down),
            ativa: fase == FaseDoTeste.download,
            serie: r?.serieDownload ?? (fase == FaseDoTeste.upload ? p!.serieDownload : null),
          ),
        ),
        Expanded(
          child: _ColunaDoPlacar(
            titulo: 'UPLOAD',
            unidade: 'Mbps',
            icone: Icons.arrow_upward_rounded,
            cor: _Cores.upload,
            valor: up == null ? null : _mbps(up),
            ativa: fase == FaseDoTeste.upload,
            serie: r?.serieUpload,
          ),
        ),
      ],
    );
  }
}

class _ColunaDoPlacar extends StatelessWidget {
  const _ColunaDoPlacar({
    required this.titulo,
    required this.unidade,
    required this.icone,
    required this.cor,
    required this.valor,
    required this.ativa,
    this.serie,
  });

  final String titulo;
  final String unidade;
  final IconData icone;
  final Color cor;
  final String? valor;
  final bool ativa;
  final List<double>? serie;

  @override
  Widget build(BuildContext context) {
    final serie = this.serie;
    return Semantics(
      label: '$titulo: ${valor ?? 'ainda sem medida'} $unidade',
      excludeSemantics: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 18,
                height: 18,
                decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: cor, width: 1.5)),
                child: Icon(icone, size: 12, color: cor),
              ),
              const SizedBox(width: 6),
              Flexible(
                child: Text(
                  titulo,
                  overflow: TextOverflow.fade,
                  softWrap: false,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    letterSpacing: 0.6,
                    color: ativa ? Colors.white : _Cores.textoFraco,
                  ),
                ),
              ),
            ],
          ),
          Padding(
            padding: const EdgeInsets.only(left: 24, top: 2),
            child: Text(unidade, style: const TextStyle(fontSize: 11, color: _Cores.textoFraco)),
          ),
          const SizedBox(height: 4),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(
              valor ?? '—',
              style: TextStyle(
                fontSize: 30,
                fontWeight: FontWeight.w600,
                height: 1.1,
                color: valor == null ? _Cores.textoFraco : Colors.white,
              ),
            ),
          ),
          if (serie != null && serie.length > 1) ...[
            const SizedBox(height: 6),
            SizedBox(height: 26, child: CustomPaint(painter: _Grafico(serie: serie, cor: cor), size: Size.infinite)),
          ],
        ],
      ),
    );
  }
}

/// A latência em detalhe: com a linha parada, durante o download, durante o upload,
/// e o jitter. Ping que sobe muito com a linha cheia é o que trava jogo e chamada de
/// vídeo quando alguém da casa está baixando.
class _Latencias extends StatelessWidget {
  const _Latencias({required this.progresso, required this.resultado});

  final ProgressoDoTeste? progresso;
  final ResultadoDoTeste? resultado;

  @override
  Widget build(BuildContext context) {
    final r = resultado;
    final p = progresso;
    final itens = [
      ('Parado', 'Ping com a linha parada', Icons.radio_button_unchecked_rounded, _Cores.ping, r?.pingMs ?? p?.pingMs),
      ('Baixando', 'Ping durante o download', Icons.arrow_downward_rounded, _Cores.download,
          r?.latenciaDownloadMs ?? p?.latenciaDownloadMs),
      ('Enviando', 'Ping durante o upload', Icons.arrow_upward_rounded, _Cores.upload,
          r?.latenciaUploadMs ?? p?.latenciaUploadMs),
      ('Jitter', 'Jitter', Icons.show_chart_rounded, _Cores.textoFraco, r?.jitterMs ?? p?.jitterMs),
    ];
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 8),
      decoration: BoxDecoration(
        color: _Cores.painel,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: _Cores.borda),
      ),
      child: Row(
        children: [
          for (final (rotulo, descricao, icone, cor, ms) in itens)
            Expanded(
              child: Semantics(
                label: '$descricao: ${ms == null ? 'ainda sem medida' : '$ms milissegundos'}',
                excludeSemantics: true,
                child: Column(
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(icone, size: 12, color: cor),
                        const SizedBox(width: 3),
                        Flexible(
                          child: Text(
                            rotulo,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 11, color: _Cores.textoFraco),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 2),
                    Text(
                      ms == null ? '—' : '$ms ms',
                      style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// O botão redondo do site. Antes do teste é grande; depois, menor, para o resultado
/// ficar em primeiro plano.
class _BotaoIniciar extends StatelessWidget {
  const _BotaoIniciar({required this.aoTocar, required this.tamanho});

  final VoidCallback aoTocar;
  final double tamanho;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: 'Iniciar teste de velocidade',
      excludeSemantics: true,
      child: Container(
        width: tamanho,
        height: tamanho,
        padding: const EdgeInsets.all(3),
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          gradient: const SweepGradient(
            colors: [_Cores.download, _Cores.upload, _Cores.download],
          ),
          boxShadow: [
            BoxShadow(color: _Cores.download.withValues(alpha: 0.35), blurRadius: 36, spreadRadius: 2),
          ],
        ),
        child: Material(
          color: _Cores.fundo,
          shape: const CircleBorder(),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: aoTocar,
            splashColor: _Cores.download.withValues(alpha: 0.25),
            child: Center(
              child: Text(
                'INICIAR',
                style: TextStyle(
                  fontSize: tamanho / 7,
                  fontWeight: FontWeight.w500,
                  letterSpacing: 1.5,
                  color: Colors.white,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// O velocímetro: arco de 270° com a escala do site (0, 5, 10, 50, 100, 250, 500,
/// 750, 1000) — espaçada por degraus e não linear, para 8 Mega e 800 Mega moverem o
/// ponteiro de forma visível. Embaixo, o gráfico da fase em curso.
class _Velocimetro extends StatelessWidget {
  const _Velocimetro({required this.progresso});

  final ProgressoDoTeste progresso;

  @override
  Widget build(BuildContext context) {
    final p = progresso;
    final (cor, escura, icone, rotulo) = switch (p.fase) {
      FaseDoTeste.upload => (_Cores.upload, _Cores.uploadEscuro, Icons.arrow_upward_rounded, 'Upload'),
      FaseDoTeste.download => (_Cores.download, _Cores.downloadEscuro, Icons.arrow_downward_rounded, 'Download'),
      _ => (_Cores.ping, _Cores.ping, Icons.sync_alt_rounded, 'Medindo o ping'),
    };
    final emVelocidade = p.fase == FaseDoTeste.download || p.fase == FaseDoTeste.upload;
    final valor = emVelocidade ? p.mbpsAgora : 0.0;
    final serie = p.fase == FaseDoTeste.upload ? p.serieUpload : p.serieDownload;

    return Semantics(
      liveRegion: true,
      label: emVelocidade ? '$rotulo: ${_mbps(valor)} megabits por segundo' : rotulo,
      excludeSemantics: true,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          SizedBox(
            width: 270,
            height: 250,
            child: TweenAnimationBuilder<double>(
              tween: Tween(end: _Mostrador.posicaoNaEscala(valor)),
              duration: const Duration(milliseconds: 250),
              builder: (_, posicao, _) => CustomPaint(
                painter: _Mostrador(posicao: posicao, cor: cor, corEscura: escura),
                child: Align(
                  alignment: const Alignment(0, 0.78),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        emVelocidade ? _mbps(valor) : (p.pingMs != null ? '${p.pingMs}' : '—'),
                        style: const TextStyle(fontSize: 34, fontWeight: FontWeight.w600, height: 1),
                      ),
                      const SizedBox(height: 4),
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(icone, size: 14, color: cor),
                          const SizedBox(width: 4),
                          Text(
                            emVelocidade ? 'Mbps' : 'ms',
                            style: const TextStyle(fontSize: 13, color: _Cores.textoFraco),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
          SizedBox(
            width: 270,
            height: 48,
            child: serie.length > 1 && emVelocidade
                ? CustomPaint(painter: _Grafico(serie: serie, cor: cor))
                : null,
          ),
        ],
      ),
    );
  }
}

class _Mostrador extends CustomPainter {
  _Mostrador({required this.posicao, required this.cor, required this.corEscura});

  /// De 0 a 1 ao longo do arco, já na escala do site.
  final double posicao;
  final Color cor;
  final Color corEscura;

  static const _marcas = [0, 5, 10, 50, 100, 250, 500, 750, 1000];
  static const _inicio = pi * 3 / 4;
  static const _varredura = pi * 3 / 2;

  /// Onde [mbps] cai no arco: cada degrau da escala ocupa o mesmo pedaço.
  static double posicaoNaEscala(double mbps) {
    if (mbps <= 0) return 0;
    final degraus = _marcas.length - 1;
    for (var i = 0; i < degraus; i++) {
      final a = _marcas[i], b = _marcas[i + 1];
      if (mbps <= b) return (i + (mbps - a) / (b - a)) / degraus;
    }
    return 1;
  }

  @override
  void paint(Canvas canvas, Size size) {
    final raio = min(size.width, size.height) / 2 - 12;
    final centro = Offset(size.width / 2, size.height / 2 + 6);
    final area = Rect.fromCircle(center: centro, radius: raio);

    final trilho = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 18
      ..color = _Cores.trilho;
    canvas.drawArc(area, _inicio, _varredura, false, trilho);

    if (posicao > 0) {
      final cheio = Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 18
        ..shader = SweepGradient(
          startAngle: 0,
          endAngle: _varredura,
          colors: [corEscura, cor],
          transform: const GradientRotation(_inicio),
        ).createShader(area);
      canvas.drawArc(area, _inicio, _varredura * posicao, false, cheio);
    }

    // Os números da escala, por dentro do arco. Os já alcançados ficam brancos.
    for (var i = 0; i < _marcas.length; i++) {
      final fracao = i / (_marcas.length - 1);
      final angulo = _inicio + _varredura * fracao;
      final ponto = centro + Offset(cos(angulo), sin(angulo)) * (raio - 30);
      final texto = TextPainter(
        text: TextSpan(
          text: '${_marcas[i]}',
          style: TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w600,
            color: posicao >= fracao && posicao > 0 ? Colors.white : _Cores.textoFraco,
          ),
        ),
        textDirection: TextDirection.ltr,
      )..layout();
      texto.paint(canvas, ponto - Offset(texto.width / 2, texto.height / 2));
    }

    // O ponteiro: afinando até a ponta e sumindo perto do centro, como o do site.
    final angulo = _inicio + _varredura * posicao;
    final direcao = Offset(cos(angulo), sin(angulo));
    final normal = Offset(-direcao.dy, direcao.dx);
    final base = centro + direcao * (raio * 0.22);
    final ponta = centro + direcao * (raio - 44);
    final ponteiro = Path()
      ..moveTo(base.dx + normal.dx * 5, base.dy + normal.dy * 5)
      ..lineTo(ponta.dx, ponta.dy)
      ..lineTo(base.dx - normal.dx * 5, base.dy - normal.dy * 5)
      ..close();
    canvas.drawPath(
      ponteiro,
      Paint()
        ..shader = LinearGradient(
          colors: [cor.withValues(alpha: 0), Colors.white],
        ).createShader(Rect.fromPoints(base, ponta)),
    );
  }

  @override
  bool shouldRepaint(_Mostrador antigo) =>
      antigo.posicao != posicao || antigo.cor != cor || antigo.corEscura != corEscura;
}

/// Linha da velocidade ao longo da fase, com o preenchimento esmaecendo para baixo.
class _Grafico extends CustomPainter {
  _Grafico({required this.serie, required this.cor});

  final List<double> serie;
  final Color cor;

  @override
  void paint(Canvas canvas, Size size) {
    if (serie.length < 2) return;
    final topo = serie.reduce(max) * 1.15;
    if (topo <= 0) return;
    final passo = size.width / (serie.length - 1);
    Offset ponto(int i) => Offset(i * passo, size.height - serie[i] / topo * size.height);

    final linha = Path()..moveTo(0, ponto(0).dy);
    for (var i = 1; i < serie.length; i++) {
      final o = ponto(i);
      linha.lineTo(o.dx, o.dy);
    }
    final area = Path.from(linha)
      ..lineTo(size.width, size.height)
      ..lineTo(0, size.height)
      ..close();

    canvas.drawPath(
      area,
      Paint()
        ..shader = LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [cor.withValues(alpha: 0.35), cor.withValues(alpha: 0)],
        ).createShader(Offset.zero & size),
    );
    canvas.drawPath(
      linha,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2
        ..strokeJoin = StrokeJoin.round
        ..color = cor,
    );
  }

  @override
  bool shouldRepaint(_Grafico antigo) => antigo.serie.length != serie.length || antigo.cor != cor;
}

/// Provedor com o IP e o servidor com a cidade — o rodapé do botão no site.
class _Identificacao extends StatelessWidget {
  const _Identificacao({required this.ip});

  final String? ip;

  @override
  Widget build(BuildContext context) {
    final conexao = context.watch<ConexaoEstado>();
    // O site descobre o provedor pelo IP. Aqui só se afirma "UpDown" quando a API
    // confirmou que o pedido saiu da nossa rede; sem isso, não se dá nome a ninguém.
    final provedor = switch ((conexao.tipo, conexao.naRedeDaUpdown)) {
      (TipoDeConexao.movel, _) => 'Dados móveis',
      (_, true) => 'UpDown Telecom',
      _ => 'Sua conexão',
    };
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(
          child: _LinhaDeIdentificacao(
            icone: Icons.person_outline_rounded,
            titulo: provedor,
            detalhe: ip ?? '—',
          ),
        ),
        const SizedBox(width: 12),
        const Expanded(
          child: _LinhaDeIdentificacao(
            icone: Icons.public_rounded,
            titulo: Ambiente.speedtestNome,
            detalhe: Ambiente.speedtestCidade,
          ),
        ),
      ],
    );
  }
}

class _LinhaDeIdentificacao extends StatelessWidget {
  const _LinhaDeIdentificacao({required this.icone, required this.titulo, required this.detalhe});

  final IconData icone;
  final String titulo;
  final String detalhe;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Container(
          width: 34,
          height: 34,
          decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: _Cores.borda, width: 1.5)),
          child: Icon(icone, size: 18, color: Colors.white),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(titulo, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700)),
              const SizedBox(height: 2),
              Text(detalhe, style: const TextStyle(fontSize: 12.5, color: _Cores.textoFraco)),
            ],
          ),
        ),
      ],
    );
  }
}

/// "Conexões: Várias | Uma" — o Multi/Single do site.
class _SeletorDeConexoes extends StatelessWidget {
  const _SeletorDeConexoes({required this.varias, required this.aoMudar});

  final bool varias;
  final ValueChanged<bool>? aoMudar;

  @override
  Widget build(BuildContext context) {
    Widget opcao(String rotulo, bool valor) {
      final escolhida = varias == valor;
      return Expanded(
        child: Semantics(
          button: true,
          selected: escolhida,
          child: InkWell(
            onTap: aoMudar == null ? null : () => aoMudar!(valor),
            borderRadius: BorderRadius.circular(999),
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 180),
              height: 40,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: escolhida ? _Cores.download : Colors.transparent,
                borderRadius: BorderRadius.circular(999),
              ),
              child: Text(
                rotulo,
                style: TextStyle(
                  fontWeight: FontWeight.w700,
                  fontSize: 13.5,
                  color: escolhida ? _Cores.fundo : (aoMudar == null ? _Cores.borda : _Cores.textoFraco),
                ),
              ),
            ),
          ),
        ),
      );
    }

    return Row(
      children: [
        const Text('Conexões', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
        const SizedBox(width: 12),
        Expanded(
          child: Container(
            padding: const EdgeInsets.all(3),
            decoration: BoxDecoration(
              color: _Cores.painel,
              borderRadius: BorderRadius.circular(999),
              border: Border.all(color: _Cores.borda),
            ),
            child: Row(children: [opcao('Várias', true), opcao('Uma', false)]),
          ),
        ),
      ],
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
            const Icon(Icons.signal_cellular_alt_rounded, size: 18, color: _Atencao.cor),
            const SizedBox(width: 10),
            Expanded(child: Text(texto, style: const TextStyle(fontSize: 12.5, height: 1.4))),
          ],
        ),
      ),
    );
  }
}

/// Âmbar que se lê sobre o fundo escuro (o `NocTokens.atencao` é para fundo claro).
class _Atencao {
  static const cor = Color(0xFFF5A524);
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
    final cor = bom ? const Color(0xFF34D399) : (fracao >= 0.4 ? _Atencao.cor : cores.error);

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: NocTokens.cartao(cores),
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
            '${resultado.variasConexoes ? 'várias conexões' : 'uma conexão'}',
            style: TextStyle(fontSize: 11.5, color: cores.onSurfaceVariant),
          ),
        ],
      ),
    );
  }
}
