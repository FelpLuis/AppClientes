import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:provider/provider.dart';

import '../../dados/detalhes_da_rede.dart';
import '../../estado/conexao_estado.dart';
import '../../nucleo/tema.dart';
import '../comum/widgets.dart';
import 'cartao_meu_wifi.dart';
import 'tela_velocidade.dart';

/// "Status da minha conexão": o celular está no Wi-Fi ou nos dados móveis, e os dados
/// da rede em uso — nome, sinal, faixa e endereços do Wi-Fi; operadora, 4G/5G e sinal
/// dos dados móveis.
///
/// O topo é o mesmo "Meu Wi-Fi" de antes (Wi-Fi da UpDown, de outra rede ou 4G). Os
/// detalhes embaixo são o que o atendente pergunta primeiro num "internet lenta", e o
/// cliente pode ler daqui em vez de procurar nas configurações do celular.
class TelaMinhaConexao extends StatefulWidget {
  const TelaMinhaConexao({super.key, this.leitor, this.pedirLocalizacao});

  /// Nos testes, a rede de mentira.
  final LeitorDeRede? leitor;
  final Future<void> Function()? pedirLocalizacao;

  @override
  State<TelaMinhaConexao> createState() => _TelaMinhaConexaoState();
}

class _TelaMinhaConexaoState extends State<TelaMinhaConexao> {
  late final LeitorDeRede _leitor = widget.leitor ?? LeitorDeRede();
  ConexaoEstado? _conexao;
  TipoDeConexao? _tipoVisto;
  DetalhesDaRede? _detalhes;

  /// A leitura que chega depois de uma troca de rede é da rede anterior.
  int _rodada = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final conexao = context.read<ConexaoEstado>();
      _conexao = conexao;
      _tipoVisto = conexao.tipo;
      conexao.addListener(_aoMudarConexao);
      conexao.atualizar();
      _ler();
    });
  }

  @override
  void dispose() {
    _conexao?.removeListener(_aoMudarConexao);
    super.dispose();
  }

  /// O celular trocou de Wi-Fi para 4G (ou o contrário) com a tela aberta.
  void _aoMudarConexao() {
    final tipo = _conexao?.tipo;
    if (tipo == null || tipo == _tipoVisto) return;
    _tipoVisto = tipo;
    _ler();
  }

  Future<void> _ler() async {
    final rodada = ++_rodada;
    final detalhes = await _leitor.ler();
    if (!mounted || rodada != _rodada) return;
    setState(() => _detalhes = detalhes);
  }

  Future<void> _atualizar() => Future.wait([
        if (_conexao != null) _conexao!.atualizar(),
        _ler(),
      ]);

  Future<void> _permitirLocalizacao() async {
    await (widget.pedirLocalizacao ?? _pedirPeloSistema)();
    await _ler();
  }

  /// Quem já negou para sempre não vê mais o diálogo: vai às configurações do app.
  static Future<void> _pedirPeloSistema() async {
    try {
      final p = await Geolocator.checkPermission();
      if (p == LocationPermission.deniedForever) {
        await Geolocator.openAppSettings();
      } else {
        await Geolocator.requestPermission();
      }
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final d = _detalhes;
    return Scaffold(
      appBar: AppBar(title: const Text('Status da minha conexão')),
      body: RefreshIndicator(
        onRefresh: _atualizar,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
          children: [
            const CartaoMeuWifi(),
            const SizedBox(height: 22),
            if (d == null)
              const _Carregando()
            else if (d.tipo != TipoDeConexao.semConexao) ...[
              TituloDeSecao(switch (d.tipo) {
                TipoDeConexao.wifi => 'Dados do Wi-Fi',
                TipoDeConexao.movel => 'Dados móveis',
                TipoDeConexao.cabo => 'Dados do cabo de rede',
                _ => 'Dados da conexão',
              }),
              _CartaoDeDados(
                detalhes: d,
                aoPermitirLocalizacao: _permitirLocalizacao,
              ),
              if (d.tipo == TipoDeConexao.wifi &&
                  (d.qualidadeDoWifi == 'Fraco' || d.qualidadeDoWifi == 'Regular')) ...[
                const SizedBox(height: 12),
                const _Dica(
                  'Sinal do Wi-Fi fraco onde você está. Chegar mais perto do aparelho da '
                  'UpDown, ou tirar paredes e móveis do caminho, costuma resolver a '
                  'lentidão sem trocar nada.',
                ),
              ],
              const SizedBox(height: 16),
              OutlinedButton.icon(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(builder: (_) => const TelaVelocidade()),
                ),
                icon: const Icon(Icons.speed_rounded, size: 18),
                label: const Text('Testar a velocidade'),
                style: OutlinedButton.styleFrom(minimumSize: const Size(0, NocTokens.alvoMinimo)),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _Carregando extends StatelessWidget {
  const _Carregando();

  @override
  Widget build(BuildContext context) => CartaoTocavel(
        child: Row(
          children: [
            const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                'Lendo os dados da sua conexão…',
                style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant),
              ),
            ),
          ],
        ),
      );
}

/// As linhas "rótulo — valor" da rede em uso. Só entra o que o sistema contou.
class _CartaoDeDados extends StatelessWidget {
  const _CartaoDeDados({required this.detalhes, required this.aoPermitirLocalizacao});

  final DetalhesDaRede detalhes;
  final VoidCallback aoPermitirLocalizacao;

  @override
  Widget build(BuildContext context) {
    final d = detalhes;
    final cores = Theme.of(context).colorScheme;
    final linhas = <Widget>[
      if (d.tipo == TipoDeConexao.wifi) ...[
        if (d.nomeDoWifi != null)
          _Linha('Nome da rede', d.nomeDoWifi!)
        else if (!d.localizacaoPermitida)
          _PedirLocalizacao(aoTocar: aoPermitirLocalizacao)
        else
          const _Linha('Nome da rede', 'Ligue a localização do celular para ver'),
        if (d.qualidadeDoWifi != null) _Linha('Sinal', '${d.qualidadeDoWifi} · ${d.sinalWifiDbm} dBm'),
        if (d.faixa != null) _Linha('Faixa', [d.faixa!, if (d.canal != null) 'canal ${d.canal}'].join(' · ')),
        if (d.velocidadeDoLinkMbps != null)
          _Linha('Velocidade entre o celular e o roteador', '${d.velocidadeDoLinkMbps} Mbps'),
        if (d.ipLocal != null) _Linha('IP no Wi-Fi', d.ipLocal!),
        if (d.gateway != null) _Linha('Roteador (gateway)', d.gateway!),
        if (d.mascara != null) _Linha('Máscara de rede', d.mascara!),
        if (d.ipv6 != null) _Linha('IPv6', d.ipv6!),
        if (d.bssid != null) _Linha('Identificador do roteador (BSSID)', d.bssid!),
      ],
      if (d.tipo == TipoDeConexao.movel) ...[
        if (d.operadora != null) _Linha('Operadora', d.operadora!),
        if (d.geracao != null) _Linha('Tecnologia', d.geracao!),
        if (d.qualidadeDoMovel != null)
          _Linha(
            'Sinal',
            [
              d.qualidadeDoMovel!,
              '${d.nivelDoSinalMovel} de 4 barras',
              if (d.sinalMovelDbm != null) '${d.sinalMovelDbm} dBm',
            ].join(' · '),
          ),
        if (d.roaming != null) _Linha('Roaming', d.roaming! ? 'Sim' : 'Não'),
      ],
      if (d.ipPublico != null) _Linha('IP público', d.ipPublico!),
    ];

    if (linhas.isEmpty) {
      return CartaoTocavel(
        child: Text(
          'O celular não informou os detalhes desta conexão.',
          style: TextStyle(fontSize: 13, color: cores.onSurfaceVariant, height: 1.4),
        ),
      );
    }

    return CartaoTocavel(
      padding: EdgeInsets.zero,
      child: Column(
        children: [
          for (var i = 0; i < linhas.length; i++) ...[
            if (i > 0) const Divider(height: 1, indent: 16, endIndent: 16),
            linhas[i],
          ],
        ],
      ),
    );
  }
}

class _Linha extends StatelessWidget {
  const _Linha(this.rotulo, this.valor);

  final String rotulo;
  final String valor;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    return Semantics(
      label: '$rotulo: $valor',
      excludeSemantics: true,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: Text(rotulo, style: TextStyle(fontSize: 13, color: cores.onSurfaceVariant, height: 1.3)),
            ),
            const SizedBox(width: 12),
            Flexible(
              child: Text(
                valor,
                textAlign: TextAlign.end,
                style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700, height: 1.3),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// O Android só entrega o nome do Wi-Fi a quem tem a permissão de localização. Aqui o
/// pedido é do cliente, num toque — nunca um diálogo do nada ao abrir a tela.
class _PedirLocalizacao extends StatelessWidget {
  const _PedirLocalizacao({required this.aoTocar});

  final VoidCallback aoTocar;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 8, 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Nome da rede', style: TextStyle(fontSize: 13, color: cores.onSurfaceVariant)),
          const SizedBox(height: 4),
          Text(
            'Para mostrar o nome do Wi-Fi, o Android pede a permissão de localização.',
            style: TextStyle(fontSize: 12.5, color: cores.onSurfaceVariant, height: 1.4),
          ),
          TextButton.icon(
            onPressed: aoTocar,
            icon: const Icon(Icons.location_on_outlined, size: 18),
            label: const Text('Permitir e ver o nome'),
          ),
        ],
      ),
    );
  }
}

class _Dica extends StatelessWidget {
  const _Dica(this.texto);

  final String texto;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: NocTokens.atencao.withValues(alpha: 0.1),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Icon(Icons.lightbulb_outline_rounded, size: 18, color: NocTokens.atencao),
            const SizedBox(width: 10),
            Expanded(child: Text(texto, style: const TextStyle(fontSize: 12.5, height: 1.4))),
          ],
        ),
      );
}
