import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../dados/api.dart';
import '../../dados/contratos.g.dart';
import '../../dados/erros.dart';
import '../../estado/autoatendimento_estado.dart';
import '../../nucleo/formatos.dart';
import '../../nucleo/tema.dart';
import '../comum/widgets.dart';

/// Faturas, 2ª via do boleto e PIX (§4.4).
///
/// Tudo vem do IXC na hora, e nada fica guardado no app: o cliente abre esta tela para
/// pagar, e pagar um valor que já mudou é pior do que esperar um segundo pela lista.
class TelaFaturas extends StatefulWidget {
  const TelaFaturas({super.key});

  @override
  State<TelaFaturas> createState() => _TelaFaturasState();
}

class _TelaFaturasState extends State<TelaFaturas> {
  ListaDeFaturas? _lista;
  String? _erro;
  bool _carregando = true;

  Api get _api => context.read<Api>();

  String? get _contratoId => context.read<AutoatendimentoEstado>().contrato?.id;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _carregar());
  }

  Future<void> _carregar() async {
    setState(() {
      _carregando = true;
      _erro = null;
    });
    try {
      final estado = context.read<AutoatendimentoEstado>();
      // Vindo direto da home, o contrato ainda não foi lido.
      if (!estado.temContrato) await estado.carregar();
      final id = _contratoId;
      if (id == null) {
        setState(() {
          _erro = 'Não encontramos um contrato ativo na sua conta.';
          _carregando = false;
        });
        return;
      }
      final lista = await _api.faturas(id);
      if (!mounted) return;
      setState(() {
        _lista = lista;
        _carregando = false;
      });
    } on ErroDaApi catch (e) {
      if (!mounted) return;
      setState(() {
        _erro = e.mensagem;
        _carregando = false;
      });
    }
  }

  void _avisar(String texto) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(texto)));
  }

  Future<void> _copiarCodigo(Fatura f) async {
    // Só os dígitos: app de banco que não aceita colar com ponto ou espaço existe.
    await Clipboard.setData(ClipboardData(text: f.linhaDigitavel!.replaceAll(RegExp(r'\D'), '')));
    _avisar('Código do boleto copiado. Cole no app do seu banco.');
  }

  Future<void> _verBoleto(Fatura f) async {
    final id = _contratoId;
    if (id == null) return;
    try {
      final link = await _api.linkDoBoleto(id, f.id);
      // Navegador do SISTEMA: ele mostra o PDF, salva e compartilha. Nunca WebView.
      final abriu = await launchUrl(Uri.parse(link.url), mode: LaunchMode.externalApplication)
          .catchError((_) => false);
      if (!abriu) _avisar('Não conseguimos abrir o boleto. Tente de novo.');
    } on ErroDaApi catch (e) {
      _avisar(e.mensagem);
    }
  }

  Future<void> _pagarComPix(Fatura f) async {
    final id = _contratoId;
    if (id == null) return;
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => _FolhaDoPix(carregar: () => _api.pixDaFatura(id, f.id), fatura: f),
    );
  }

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final lista = _lista;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Faturas e pagamento'),
        actions: [if (lista?.simulado ?? false) const Padding(
          padding: EdgeInsets.only(right: 16),
          child: Center(child: SeloDemo()),
        )],
      ),
      body: RefreshIndicator(
        onRefresh: _carregar,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
          children: [
            if (_carregando)
              const Padding(
                padding: EdgeInsets.only(top: 80),
                child: Center(child: CircularProgressIndicator()),
              )
            else if (_erro != null) ...[
              const SizedBox(height: 60),
              Icon(Icons.receipt_long_rounded, size: 48, color: cores.onSurfaceVariant),
              const SizedBox(height: 12),
              Text(_erro!, textAlign: TextAlign.center, style: TextStyle(color: cores.onSurfaceVariant)),
              const SizedBox(height: 16),
              Center(
                child: OutlinedButton.icon(
                  onPressed: _carregar,
                  icon: const Icon(Icons.refresh_rounded),
                  label: const Text('Tentar de novo'),
                ),
              ),
            ] else if (lista!.faturas.isEmpty) ...[
              const SizedBox(height: 60),
              Icon(Icons.check_circle_rounded, size: 48, color: NocTokens.sucesso),
              const SizedBox(height: 12),
              const Text('Nenhuma fatura por aqui.', textAlign: TextAlign.center),
            ] else ...[
              // Como no modelo: primeiro o que falta pagar, em destaque; depois o
              // histórico, compacto. As duas partes na mesma tela — quem paga quer
              // conferir na hora que a do mês passado baixou.
              for (final f in lista.faturas.where((f) => f.situacao != FaturaSituacao.paga)) ...[
                _CartaoDaFatura(
                  fatura: f,
                  aoCopiar: () => _copiarCodigo(f),
                  aoVerBoleto: () => _verBoleto(f),
                  aoPagarComPix: () => _pagarComPix(f),
                ),
                const SizedBox(height: 14),
              ],
              if (lista.faturas.every((f) => f.situacao == FaturaSituacao.paga)) ...[
                const _TudoEmDia(),
                const SizedBox(height: 14),
              ],
              if (lista.faturas.any((f) => f.situacao == FaturaSituacao.paga)) ...[
                const SizedBox(height: 8),
                const TituloDeSecao('Histórico de pagamentos'),
                for (final f in lista.faturas.where((f) => f.situacao == FaturaSituacao.paga)) ...[
                  _LinhaDaFaturaPaga(fatura: f),
                  const SizedBox(height: 10),
                ],
              ],
            ],
          ],
        ),
      ),
    );
  }
}

class _CartaoDaFatura extends StatelessWidget {
  const _CartaoDaFatura({
    required this.fatura,
    required this.aoCopiar,
    required this.aoVerBoleto,
    required this.aoPagarComPix,
  });

  final Fatura fatura;
  final VoidCallback aoCopiar;
  final VoidCallback aoVerBoleto;
  final VoidCallback aoPagarComPix;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final f = fatura;
    final (rotulo, cor) = switch (f.situacao) {
      FaturaSituacao.vencida => ('Vencida', cores.error),
      FaturaSituacao.aberta => ('Em aberto', NocTokens.sucesso),
      FaturaSituacao.paga => ('Paga', NocTokens.sucesso),
    };
    final paga = f.situacao == FaturaSituacao.paga;

    return CartaoTocavel(
      padding: const EdgeInsets.all(18),
      borda: f.situacao == FaturaSituacao.vencida ? cores.error.withValues(alpha: 0.5) : null,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  'Fatura de ${_mesPorExtenso(f.vencimento)}',
                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16),
                ),
              ),
              SeloDeSituacao(rotulo, cor: cor),
            ],
          ),
          const SizedBox(height: 14),
          Text('Valor', style: TextStyle(fontSize: 12.5, color: cores.onSurfaceVariant)),
          Text(
            Formatos.reais(paga ? f.valorCentavos : f.valorEmAbertoCentavos),
            style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 30, height: 1.2),
          ),
          const SizedBox(height: 4),
          Row(
            children: [
              Icon(Icons.event_rounded, size: 16, color: cores.onSurfaceVariant),
              const SizedBox(width: 6),
              Text(
                paga && f.pagaEm != null
                    ? 'Paga em ${Formatos.data(f.pagaEm!)}'
                    : 'Vence em ${Formatos.data(f.vencimento)}',
                style: TextStyle(fontSize: 13.5, color: cores.onSurfaceVariant),
              ),
            ],
          ),
          if (!paga) ...[
            const SizedBox(height: 16),
            SizedBox(
              width: double.infinity,
              child: FilledButton.icon(
                onPressed: aoPagarComPix,
                icon: const Icon(Icons.pix_rounded),
                label: const Text('Pagar com PIX'),
              ),
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: aoVerBoleto,
                    style: OutlinedButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 10)),
                    icon: const Icon(Icons.receipt_long_rounded, size: 18),
                    label: const Text('Ver boleto'),
                  ),
                ),
                if (f.linhaDigitavel != null) ...[
                  const SizedBox(width: 8),
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: aoCopiar,
                      style: OutlinedButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 10)),
                      icon: const Icon(Icons.copy_rounded, size: 18),
                      label: const FittedBox(child: Text('Copiar código')),
                    ),
                  ),
                ],
              ],
            ),
          ],
        ],
      ),
    );
  }
}

/// Fatura paga, no histórico: uma linha, como a lista do modelo.
class _LinhaDaFaturaPaga extends StatelessWidget {
  const _LinhaDaFaturaPaga({required this.fatura});

  final Fatura fatura;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final f = fatura;
    return CartaoTocavel(
      padding: const EdgeInsets.all(14),
      child: Row(
        children: [
          const IconeEmCaixa(Icons.check_rounded, cor: NocTokens.sucesso, tamanho: 40),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  Formatos.reais(f.valorCentavos),
                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15.5),
                ),
                const SizedBox(height: 2),
                Text(
                  f.pagaEm != null
                      ? 'Paga em ${Formatos.data(f.pagaEm!)}'
                      : 'Fatura de ${_mesPorExtenso(f.vencimento)}',
                  style: TextStyle(fontSize: 12.5, color: cores.onSurfaceVariant),
                ),
              ],
            ),
          ),
          const SeloDeSituacao('Paga', cor: NocTokens.sucesso),
        ],
      ),
    );
  }
}

class _TudoEmDia extends StatelessWidget {
  const _TudoEmDia();

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    return CartaoTocavel(
      padding: const EdgeInsets.all(18),
      child: Row(
        children: [
          const IconeEmCaixa(Icons.verified_rounded, cor: NocTokens.sucesso, tamanho: 46),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Tudo em dia!', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
                const SizedBox(height: 2),
                Text(
                  'Nenhuma fatura em aberto agora.',
                  style: TextStyle(fontSize: 13, color: cores.onSurfaceVariant),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// "setembro/2026". Escrito à mão, e não com `DateFormat('MMMM', 'pt_BR')`: isso
/// depende de os dados de localidade estarem carregados, e esta tela não pode quebrar
/// por causa de um nome de mês.
///
/// Recebe a data como vem do IXC (`aaaa-mm-dd`); fora disso devolve o texto como veio.
String _mesPorExtenso(String aaaaMmDd) {
  const meses = [
    'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
    'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
  ];
  final m = RegExp(r'^(\d{4})-(\d{2})-\d{2}$').firstMatch(aaaaMmDd);
  final mes = m == null ? null : int.tryParse(m[2]!);
  if (mes == null || mes < 1 || mes > 12) return aaaaMmDd;
  return '${meses[mes - 1]}/${m![1]}';
}

/// QR Code e "copia e cola". O QR é desenhado no aparelho a partir do código, para
/// sair nítido em qualquer tela — a imagem do IXC fica de reserva.
class _FolhaDoPix extends StatefulWidget {
  const _FolhaDoPix({required this.carregar, required this.fatura});

  final Future<PixDaFatura> Function() carregar;
  final Fatura fatura;

  @override
  State<_FolhaDoPix> createState() => _FolhaDoPixState();
}

class _FolhaDoPixState extends State<_FolhaDoPix> {
  late final Future<PixDaFatura> _pix = widget.carregar();

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;

    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
      child: FutureBuilder<PixDaFatura>(
        future: _pix,
        builder: (context, s) {
          if (s.connectionState != ConnectionState.done) {
            return const SizedBox(height: 220, child: Center(child: CircularProgressIndicator()));
          }
          if (s.hasError) {
            final erro = s.error;
            return SizedBox(
              height: 200,
              child: Center(
                child: Text(
                  erro is ErroDaApi ? erro.mensagem : 'Não conseguimos gerar o PIX agora.',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: cores.error),
                ),
              ),
            );
          }
          final pix = s.data!;
          return SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Row(
                  children: [
                    Icon(Icons.pix_rounded, color: cores.primary),
                    const SizedBox(width: 10),
                    const Expanded(
                      child: Text('Pagar com PIX',
                          style: TextStyle(fontWeight: FontWeight.w800, fontSize: 18)),
                    ),
                    if (pix.simulado) const SeloDemo(),
                    IconButton(
                      onPressed: () => Navigator.of(context).pop(),
                      icon: const Icon(Icons.close_rounded),
                      tooltip: 'Fechar',
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Text(
                  '${Formatos.reais(pix.valorCentavos)} · vence em ${Formatos.data(widget.fatura.vencimento)}',
                  style: TextStyle(color: cores.onSurfaceVariant),
                ),
                const SizedBox(height: 16),
                // Fundo branco sempre: leitor de QR em tema escuro erra com código claro.
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: QrImageView(data: pix.copiaECola, size: 220, backgroundColor: Colors.white),
                ),
                const SizedBox(height: 16),
                Text(
                  'Abra o app do seu banco, escolha PIX e "copia e cola", ou leia o QR Code '
                  'com outro celular.',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 13, height: 1.4, color: cores.onSurfaceVariant),
                ),
                const SizedBox(height: 14),
                SizedBox(
                  width: double.infinity,
                  height: NocTokens.alvoMinimo,
                  child: FilledButton.icon(
                    onPressed: () async {
                      await Clipboard.setData(ClipboardData(text: pix.copiaECola));
                      if (!context.mounted) return;
                      ScaffoldMessenger.of(context)
                        ..hideCurrentSnackBar()
                        ..showSnackBar(const SnackBar(
                            content: Text('Código PIX copiado. Cole no app do seu banco.')));
                    },
                    icon: const Icon(Icons.copy_rounded),
                    label: const Text('Copiar código PIX'),
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}
