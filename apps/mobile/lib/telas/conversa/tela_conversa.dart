import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../dados/contratos.g.dart';
import '../../dados/diagnostico_do_aparelho.dart';
import '../../dados/erros.dart';
import '../../dados/fila_local.dart';
import '../../dados/ws.dart';
import '../../dados/api.dart';
import '../../estado/chamados_estado.dart';
import '../../estado/conversa_estado.dart';
import '../atendimento/tela_nova_conversa.dart';
import '../comum/widgets.dart';
import 'bolha.dart';
import 'compositor.dart';

/// A conversa do chamado — a tela mais importante do app.
class TelaConversa extends StatelessWidget {
  const TelaConversa({super.key, required this.chamado});

  final Chamado chamado;

  @override
  Widget build(BuildContext context) {
    return ChangeNotifierProvider(
      create: (_) => ConversaEstado(
        api: context.read<Api>(),
        canal: context.read<CanalDeEventos>(),
        fila: context.read<FilaLocal>(),
        chamado: chamado,
      ),
      child: _Conteudo(chamado: chamado),
    );
  }
}

class _Conteudo extends StatefulWidget {
  const _Conteudo({required this.chamado});

  final Chamado chamado;

  @override
  State<_Conteudo> createState() => _ConteudoState();
}

class _ConteudoState extends State<_Conteudo> {
  final _rolagem = ScrollController();
  late final ChamadosEstado _chamados = context.read<ChamadosEstado>();

  /// Releitura de conexão, local e velocidade a cada 20 s (só suporte, só aberto).
  VigiaDeConexao? _vigia;

  @override
  void initState() {
    super.initState();
    // Depois do primeiro quadro: zerar o contador notifica a barra inferior, e
    // notificar durante o build de outra tela é erro no Flutter.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _chamados.entrouNaConversa(widget.chamado.id);
    });
    final c = widget.chamado;
    if (c.canal == Canal.suporte && c.status != StatusChamado.fechado) {
      _vigia = context.read<Diagnosticador?>()?.vigiarConexao(c.id);
    }
  }

  void _rolarParaOFim() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!_rolagem.hasClients) return;
      _rolagem.animateTo(
        _rolagem.position.maxScrollExtent,
        duration: const Duration(milliseconds: 250),
        curve: Curves.easeOut,
      );
    });
  }

  @override
  void dispose() {
    _chamados.saiuDaConversa(widget.chamado.id);
    _vigia?.parar();
    _rolagem.dispose();
    super.dispose();
  }

  Future<void> _fechar() async {
    final porEmail = await showDialog<bool>(
      context: context,
      builder: (contexto) => AlertDialog(
        title: const Text('Encerrar esta conversa?'),
        content: const Text(
          'Você pode receber a conversa inteira por e-mail, com protocolo e anexos. '
          'O link vale por 7 dias.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(contexto).pop(null),
            child: const Text('Voltar'),
          ),
          TextButton(
            onPressed: () => Navigator.of(contexto).pop(false),
            child: const Text('Só encerrar'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(contexto).pop(true),
            child: const Text('Encerrar e receber'),
          ),
        ],
      ),
    );
    if (porEmail == null || !mounted) return;

    try {
      await context.read<ChamadosEstado>().fechar(widget.chamado.id, porEmail: porEmail);
      if (!mounted) return;
      Navigator.of(context).pop();
    } on ErroDaApi catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.mensagem)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final conversa = context.watch<ConversaEstado>();
    final itens = conversa.itens;
    // A versão da lista, e não a que abriu a tela: quando o atendente encerra pelo
    // console, o evento recarrega a lista e o compositor dá lugar ao aviso na hora.
    final atual = context.watch<ChamadosEstado>().porId(widget.chamado.id) ?? widget.chamado;
    final fechado = atual.status == StatusChamado.fechado;
    // Encerrado pelo atendente com a tela aberta: a conexão não interessa mais a ninguém.
    if (fechado) _vigia?.parar();

    if (itens.isNotEmpty) _rolarParaOFim();

    return Scaffold(
      appBar: AppBar(
        centerTitle: false,
        titleSpacing: 0,
        // O "Atendimento Online" do modelo: avatar da UpDown, assunto e o protocolo
        // (copiável) no lugar do "online", que o app não tem como garantir.
        title: Row(
          children: [
            ExcludeSemantics(
              child: CircleAvatar(
                radius: 19,
                backgroundColor: Colors.white.withValues(alpha: 0.16),
                child: const Icon(Icons.support_agent_rounded, color: Colors.white, size: 22),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    widget.chamado.assunto ?? 'Atendimento',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
                  ),
                  _Protocolo(protocolo: widget.chamado.protocolo),
                ],
              ),
            ),
          ],
        ),
        actions: [
          if (!fechado)
            IconButton(
              onPressed: _fechar,
              icon: const Icon(Icons.check_circle_outline_rounded),
              tooltip: 'Encerrar conversa',
            ),
        ],
      ),
      body: Column(
        children: [
          if (conversa.erro != null)
            Padding(
              padding: const EdgeInsets.all(12),
              child: FaixaDeErro(mensagem: conversa.erro!),
            ),
          Expanded(
            child: conversa.carregando
                ? const Center(child: CircularProgressIndicator())
                : itens.isEmpty
                    ? const EstadoVazio(
                        icone: Icons.forum_outlined,
                        titulo: 'Conversa aberta',
                        descricao: 'Escreva, mande uma foto ou grave um áudio. '
                            'Um atendente responde por aqui.',
                      )
                    : ListView.builder(
                        controller: _rolagem,
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        itemCount: itens.length,
                        itemBuilder: (_, i) => Bolha(
                          item: itens[i],
                          aoTentarDeNovo: conversa.despacharFila,
                        ),
                      ),
          ),
          if (conversa.atendenteDigitando) const _Digitando(),
          if (fechado)
            Container(
              width: double.infinity,
              padding: const EdgeInsets.fromLTRB(16, 14, 16, 16),
              color: cores.surfaceContainerHighest,
              child: SafeArea(
                top: false,
                child: Column(
                  children: [
                    Text(
                      'Esta conversa foi encerrada.',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: cores.onSurfaceVariant),
                    ),
                    const SizedBox(height: 10),
                    FilledButton.icon(
                      onPressed: () => Navigator.of(context).pushReplacement(
                        MaterialPageRoute<void>(
                          builder: (_) => TelaNovaConversa(canalSugerido: atual.canal),
                        ),
                      ),
                      icon: const Icon(Icons.add_comment_rounded),
                      label: const Text('Começar outra conversa'),
                    ),
                  ],
                ),
              ),
            )
          else
            Compositor(
              aoEnviarTexto: (t) => conversa.enviar(texto: t),
              aoEnviarAnexo: (bytes, mime, duracao) =>
                  conversa.enviar(anexo: bytes, mime: mime, duracao: duracao),
              aoDigitar: conversa.avisarQueDigita,
            ),
        ],
      ),
    );
  }
}

/// O protocolo fica visível e copiável no topo (§13.4): é o número que o cliente
/// repete em qualquer canal, inclusive fora do app.
class _Protocolo extends StatelessWidget {
  const _Protocolo({required this.protocolo});

  final String protocolo;

  void _copiar(BuildContext context) {
    Clipboard.setData(ClipboardData(text: protocolo));
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('Protocolo $protocolo copiado.')),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: 'Protocolo $protocolo. Toque para copiar.',
      onTap: () => _copiar(context),
      excludeSemantics: true,
      child: InkWell(
        onTap: () => _copiar(context),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 2),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                protocolo,
                style: TextStyle(
                  fontSize: 12,
                  color: Colors.white.withValues(alpha: 0.75),
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
              const SizedBox(width: 5),
              Icon(
                Icons.copy_rounded,
                size: 12,
                color: Colors.white.withValues(alpha: 0.6),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Digitando extends StatelessWidget {
  const _Digitando();

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 8),
      color: cores.surface,
      child: Row(
        children: [
          SizedBox(
            width: 28,
            height: 12,
            child: Row(
              children: List.generate(3, (i) {
                return Padding(
                  padding: const EdgeInsets.only(right: 4),
                  child: _Ponto(atraso: i * 180),
                );
              }),
            ),
          ),
          Text(
            'Atendimento está digitando',
            style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant),
          ),
        ],
      ),
    );
  }
}

class _Ponto extends StatefulWidget {
  const _Ponto({required this.atraso});

  final int atraso;

  @override
  State<_Ponto> createState() => _PontoState();
}

class _PontoState extends State<_Ponto> with SingleTickerProviderStateMixin {
  late final AnimationController _controle = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 900),
  );

  @override
  void initState() {
    super.initState();
    Future<void>.delayed(Duration(milliseconds: widget.atraso), () {
      if (mounted) _controle.repeat(reverse: true);
    });
  }

  @override
  void dispose() {
    _controle.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return FadeTransition(
      opacity: _controle,
      child: Container(
        width: 6,
        height: 6,
        decoration: BoxDecoration(
          color: Theme.of(context).colorScheme.primary,
          shape: BoxShape.circle,
        ),
      ),
    );
  }
}
