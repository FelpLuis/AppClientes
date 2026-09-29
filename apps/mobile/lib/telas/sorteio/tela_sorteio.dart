import 'dart:async';

import 'package:flutter/material.dart';

import '../../dados/api.dart';
import '../../dados/contratos.g.dart';
import '../../dados/erros.dart';
import '../../nucleo/tema.dart';
import '../comum/widgets.dart';

/// A tela do sorteio (§9.4).
///
/// O §9.4 lista cinco coisas que precisam estar **sempre visíveis**, e a tela é
/// organizada em torno delas, nesta ordem:
///
///   1. o prêmio;
///   2. quantos bilhetes eu tenho **e por quê**;
///   3. a data, em contagem regressiva;
///   4. o que fazer para continuar participando;
///   5. quem ganhou antes, com o link da verificação.
///
/// O item 2 é o que mais economiza atendimento. Uma tela que mostra "0 bilhetes" e
/// cala gera o chamado "por que eu não estou concorrendo?"; uma que diz "para
/// concorrer, a fatura precisa estar em dia" resolve sozinha — e ainda cobra.
class TelaSorteio extends StatefulWidget {
  const TelaSorteio({super.key, required this.api});

  final Api api;

  @override
  State<TelaSorteio> createState() => _TelaSorteioState();
}

class _TelaSorteioState extends State<TelaSorteio> {
  SorteioDetalhado? _sorteio;
  String? _erro;
  bool _carregando = true;
  Timer? _relogio;
  Duration _faltam = Duration.zero;

  @override
  void initState() {
    super.initState();
    _carregar();
  }

  @override
  void dispose() {
    _relogio?.cancel();
    super.dispose();
  }

  Future<void> _carregar() async {
    try {
      final s = await widget.api.sorteioDetalhado();
      if (!mounted) return;
      setState(() {
        _sorteio = s;
        _erro = null;
        _carregando = false;
        _faltam = Duration(seconds: s?.faltamSegundos ?? 0);
      });
      _relogio?.cancel();
      if (s != null && _faltam > Duration.zero) {
        // A contagem regressiva desce do valor que o SERVIDOR mandou, e não da
        // diferença para o relógio do aparelho: celular com hora errada mostraria
        // "faltam -3 dias" e ninguém entenderia por quê.
        _relogio = Timer.periodic(const Duration(seconds: 1), (t) {
          if (!mounted) return t.cancel();
          setState(() {
            _faltam = _faltam - const Duration(seconds: 1);
            if (_faltam <= Duration.zero) t.cancel();
          });
        });
      }
    } on ErroDaApi catch (e) {
      if (mounted) setState(() => (_erro = e.mensagem, _carregando = false));
    } catch (_) {
      if (mounted) {
        setState(() => (_erro = 'Não deu para carregar o sorteio agora.', _carregando = false));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = _sorteio;

    return Scaffold(
      appBar: AppBar(title: const Text('Sorteio')),
      body: _carregando
          ? const Center(child: CircularProgressIndicator())
          : s == null
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: _erro != null
                        ? FaixaDeErro(mensagem: _erro!, aoTentar: _carregar)
                        : const EstadoVazio(
                            icone: Icons.card_giftcard_outlined,
                            titulo: 'Nenhum sorteio no ar',
                            descricao:
                                'Quando a próxima campanha abrir, ela aparece aqui com o '
                                'prêmio e seus bilhetes.',
                          ),
                  ),
                )
              : RefreshIndicator(
                  onRefresh: _carregar,
                  child: ListView(
                    padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
                    children: [
                      _Premio(sorteio: s),
                      const SizedBox(height: 16),
                      _Regressiva(faltam: _faltam, quando: s.sorteioEm),
                      const SizedBox(height: 16),
                      _Bilhetes(sorteio: s),
                      const SizedBox(height: 16),
                      _ComoContinuar(texto: s.comoContinuar),
                      const SizedBox(height: 16),
                      if (s.commitHash != null) _Commit(sorteio: s),
                      if (s.anteriores.isNotEmpty) ...[
                        const SizedBox(height: 16),
                        _Anteriores(anteriores: s.anteriores),
                      ],
                      const SizedBox(height: 16),
                      _Regulamento(texto: s.regrasMd),
                    ],
                  ),
                ),
    );
  }
}

class _Premio extends StatelessWidget {
  const _Premio({required this.sorteio});

  final SorteioDetalhado sorteio;

  @override
  Widget build(BuildContext context) {
    // Destaque roxo, a cor dos sorteios no app (atalho da home, cartão do Início).
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [Color(0xFF3B1E7A), NocTokens.atalhoVioleta],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(NocTokens.raio),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.emoji_events_rounded, color: Colors.white, size: 22),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  sorteio.titulo,
                  style: TextStyle(color: Colors.white.withValues(alpha: 0.85)),
                ),
              ),
              // O selo nunca some enquanto `valendo` for falso. Um diretor não
              // pode confundir simulação com campanha no ar.
              if (!sorteio.valendo) const SeloDemo(),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            sorteio.premio,
            style: const TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.w800),
          ),
          if (!sorteio.valendo) ...[
            const SizedBox(height: 14),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.14),
                borderRadius: BorderRadius.circular(12),
              ),
              child: const Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(Icons.info_outline, size: 18, color: Colors.white),
                  SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      'Simulação: nenhum prêmio está sendo distribuído. A campanha só vai '
                      'ao ar com a autorização da Secretaria de Prêmios e Apostas.',
                      style: TextStyle(fontSize: 12, color: Colors.white, height: 1.4),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _Regressiva extends StatelessWidget {
  const _Regressiva({required this.faltam, required this.quando});

  final Duration faltam;
  final DateTime quando;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final d = quando.toLocal();

    if (faltam <= Duration.zero) {
      return Card(
        child: ListTile(
          leading: Icon(Icons.event_available, color: cores.primary),
          title: const Text('O sorteio já aconteceu'),
          subtitle: Text('em ${d.day}/${d.month}/${d.year}'),
        ),
      );
    }

    final dias = faltam.inDays;
    final horas = faltam.inHours % 24;
    final minutos = faltam.inMinutes % 60;
    final segundos = faltam.inSeconds % 60;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            Text('Sorteio em', style: TextStyle(color: cores.onSurfaceVariant)),
            const SizedBox(height: 8),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                _Caixa(valor: dias, rotulo: 'dias'),
                _Caixa(valor: horas, rotulo: 'h'),
                _Caixa(valor: minutos, rotulo: 'min'),
                _Caixa(valor: segundos, rotulo: 's'),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')}/${d.year}'
              ' às ${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}',
              style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant),
            ),
          ],
        ),
      ),
    );
  }
}

class _Caixa extends StatelessWidget {
  const _Caixa({required this.valor, required this.rotulo});

  final int valor;
  final String rotulo;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 6),
      child: Column(
        children: [
          Container(
            width: 56,
            padding: const EdgeInsets.symmetric(vertical: 10),
            decoration: BoxDecoration(
              color: cores.primaryContainer,
              borderRadius: BorderRadius.circular(10),
            ),
            child: Text(
              valor.toString().padLeft(2, '0'),
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 22,
                fontWeight: FontWeight.bold,
                color: cores.onPrimaryContainer,
              ),
            ),
          ),
          const SizedBox(height: 4),
          Text(rotulo, style: TextStyle(fontSize: 11, color: cores.onSurfaceVariant)),
        ],
      ),
    );
  }
}

class _Bilhetes extends StatelessWidget {
  const _Bilhetes({required this.sorteio});

  final SorteioDetalhado sorteio;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Text(
                  sorteio.meusBilhetes.isEmpty
                      ? 'Você não tem bilhetes'
                      : 'Seus bilhetes (${sorteio.meusBilhetes.length})',
                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                ),
                const Spacer(),
                Text(
                  '${sorteio.participantes} concorrendo',
                  style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant),
                ),
              ],
            ),
            const SizedBox(height: 12),
            if (sorteio.motivoSemBilhete != null)
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(Icons.help_outline, size: 18, color: cores.onSurfaceVariant),
                  const SizedBox(width: 8),
                  Expanded(child: Text(sorteio.motivoSemBilhete!)),
                ],
              ),
            // Cada bilhete diz POR QUE existe. Sem isso, "você tem 2" é número sem
            // significado — e o cliente não sabe o que fazer para ter mais.
            for (final b in sorteio.meusBilhetes)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                      decoration: BoxDecoration(
                        color: cores.primary,
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Text(
                        '#${b.numero}',
                        style: TextStyle(
                          color: cores.onPrimary,
                          fontWeight: FontWeight.bold,
                          fontFamily: 'monospace',
                        ),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Text(
                        b.porQue,
                        style: TextStyle(fontSize: 13, color: cores.onSurfaceVariant),
                      ),
                    ),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _ComoContinuar extends StatelessWidget {
  const _ComoContinuar({required this.texto});

  final String texto;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: ListTile(
        leading: Icon(Icons.check_circle_outline, color: Theme.of(context).colorScheme.primary),
        title: const Text('Para continuar participando'),
        subtitle: Text(texto),
      ),
    );
  }
}

/// O commit publicado, na tela do cliente.
///
/// Mostrar o hash a quem não vai conferir parece inútil — e é justamente o contrário:
/// o valor está em ele estar ali **antes** do sorteio, visível, para quem quiser
/// anotar. É o que transforma "confie em nós" em "confira depois".
class _Commit extends StatelessWidget {
  const _Commit({required this.sorteio});

  final SorteioDetalhado sorteio;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(Icons.verified_outlined, size: 18, color: cores.primary),
                const SizedBox(width: 8),
                const Text(
                  'Este sorteio é verificável',
                  style: TextStyle(fontWeight: FontWeight.bold),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              'Publicamos o código da semente ANTES do período. Depois do sorteio, revelamos '
              'a semente — e qualquer pessoa refaz a conta e confere o ganhador.',
              style: TextStyle(fontSize: 13, color: cores.onSurfaceVariant),
            ),
            const SizedBox(height: 10),
            SelectableText(
              sorteio.commitHash!,
              style: const TextStyle(fontFamily: 'monospace', fontSize: 11),
            ),
            if (sorteio.urlDeVerificacao != null) ...[
              const SizedBox(height: 10),
              SelectableText(
                sorteio.urlDeVerificacao!,
                style: TextStyle(fontSize: 12, color: cores.primary),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _Anteriores extends StatelessWidget {
  const _Anteriores({required this.anteriores});

  final List<GanhadorAnterior> anteriores;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Quem ganhou antes', style: TextStyle(fontWeight: FontWeight.bold)),
            const SizedBox(height: 4),
            Text(
              'Cada resultado tem uma página pública com a conta inteira.',
              style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant),
            ),
            const SizedBox(height: 12),
            for (final g in anteriores)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('${g.ganhador} · bilhete #${g.bilheteVencedor}',
                        style: const TextStyle(fontWeight: FontWeight.w600)),
                    Text(
                      '${g.premio} · ${_data(g.sorteadoEm)}',
                      style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant),
                    ),
                    SelectableText(
                      g.urlDeVerificacao,
                      style: TextStyle(fontSize: 11, color: cores.primary),
                    ),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _Regulamento extends StatelessWidget {
  const _Regulamento({required this.texto});

  final String texto;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: ExpansionTile(
        title: const Text('Regulamento'),
        childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        children: [Align(alignment: Alignment.centerLeft, child: Text(texto))],
      ),
    );
  }
}

String _data(DateTime quando) {
  final d = quando.toLocal();
  return '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')}/${d.year}';
}
