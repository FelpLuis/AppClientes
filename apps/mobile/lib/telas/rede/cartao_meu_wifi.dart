import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../estado/conexao_estado.dart';
import '../../nucleo/tema.dart';
import '../ferramentas/tela_autoatendimento.dart';

/// "Meu Wi-Fi": o celular está mesmo no Wi-Fi de casa, ou caiu para o 4G?
///
/// Fica no topo da home porque responde a pergunta que vem antes de todas as outras:
/// teste de velocidade no 4G mede o pacote de dados, e reiniciar o aparelho não
/// adianta nada para quem nem está no Wi-Fi.
class CartaoMeuWifi extends StatelessWidget {
  const CartaoMeuWifi({super.key});

  @override
  Widget build(BuildContext context) {
    final conexao = context.watch<ConexaoEstado>();
    final cores = Theme.of(context).colorScheme;
    final s = _Situacao.de(conexao, cores);

    return Material(
      color: cores.surface,
      borderRadius: BorderRadius.circular(NocTokens.raio),
      elevation: NocTokens.elevacao(cores),
      shadowColor: NocTokens.corDaSombra,
      child: Container(
        padding: const EdgeInsets.fromLTRB(16, 12, 8, 16),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(NocTokens.raio),
          border: Border.all(color: s.alerta ? s.cor : NocTokens.borda(cores)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(
                    color: s.cor.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Icon(s.icone, color: s.cor),
                ),
                const SizedBox(width: 12),
                Expanded(
                  // liveRegion: quem usa leitor de tela ouve a troca de Wi-Fi para 4G
                  // sem precisar voltar ao cartão.
                  child: Semantics(
                    liveRegion: true,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'MEU WI-FI',
                          style: TextStyle(
                            fontSize: 10.5,
                            letterSpacing: 0.8,
                            fontWeight: FontWeight.w700,
                            color: cores.onSurfaceVariant,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          s.titulo,
                          style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                        ),
                      ],
                    ),
                  ),
                ),
                IconButton(
                  onPressed: conexao.verificando ? null : conexao.atualizar,
                  tooltip: 'Conferir de novo',
                  icon: conexao.verificando
                      ? const SizedBox(
                          width: 18,
                          height: 18,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.refresh_rounded),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: Text(
                s.texto,
                style: TextStyle(fontSize: 12.5, height: 1.4, color: cores.onSurfaceVariant),
              ),
            ),
            if (conexao.tipo == TipoDeConexao.movel) ...[
              const SizedBox(height: 12),
              OutlinedButton.icon(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(builder: (_) => const TelaAutoatendimento()),
                ),
                icon: const Icon(Icons.router_outlined, size: 18),
                label: const Text('Ver meu aparelho da UpDown'),
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(0, NocTokens.alvoMinimo),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// O que o cartão diz em cada combinação de "tipo de rede" × "é a rede da UpDown".
class _Situacao {
  const _Situacao(this.titulo, this.texto, this.icone, this.cor, {this.alerta = false});

  final String titulo;
  final String texto;
  final IconData icone;
  final Color cor;

  /// Pinta a borda: é o caso em que o cliente precisa fazer alguma coisa.
  final bool alerta;

  static _Situacao de(ConexaoEstado c, ColorScheme cores) {
    final naRede = c.naRedeDaUpdown;
    switch (c.tipo) {
      case null:
        return _Situacao(
          'Conferindo sua conexão…',
          'Um instante: vendo se o celular está no Wi-Fi ou nos dados móveis.',
          Icons.wifi_find_rounded,
          cores.onSurfaceVariant,
        );
      case TipoDeConexao.movel:
        return const _Situacao(
          'Você está no 4G, não no Wi-Fi',
          'O celular está usando o pacote de dados. Se você está em casa, confira se o '
              'Wi-Fi do celular está ligado e conectado na sua rede. Se a rede da casa '
              'sumiu, veja como está o seu aparelho da UpDown.',
          Icons.signal_cellular_alt_rounded,
          NocTokens.atencao,
          alerta: true,
        );
      case TipoDeConexao.semConexao:
        return const _Situacao(
          'Seu celular está sem internet',
          'Nem Wi-Fi nem dados móveis. Se o Wi-Fi de casa sumiu, confira se o aparelho '
              'da UpDown está ligado na tomada e com as luzes acesas.',
          Icons.signal_wifi_off_rounded,
          NocTokens.danger500,
          alerta: true,
        );
      case TipoDeConexao.wifi:
      case TipoDeConexao.cabo:
        final wifi = c.tipo == TipoDeConexao.wifi;
        final meio = wifi ? 'Wi-Fi' : 'cabo de rede';
        final icone = wifi ? Icons.wifi_rounded : Icons.settings_ethernet_rounded;
        if (naRede == true) {
          return _Situacao(
            'Você está no $meio da UpDown',
            'Tudo o que você usar agora passa pela sua internet UpDown, sem gastar o '
                'pacote de dados do celular.',
            icone,
            NocTokens.sucesso,
          );
        }
        if (naRede == false) {
          return _Situacao(
            'Você está num $meio de outra rede',
            'Esta conexão não é da UpDown — pode ser o Wi-Fi do trabalho, de um vizinho '
                'ou o roteador de outro celular. Para testar a sua internet, conecte no '
                'Wi-Fi da sua casa.',
            icone,
            NocTokens.atencao,
            alerta: true,
          );
        }
        return _Situacao(
          'Você está no $meio',
          c.verificando
              ? 'Conferindo se é a rede da UpDown…'
              : 'O celular está usando o $meio, não o pacote de dados.',
          icone,
          NocTokens.sucesso,
        );
      case TipoDeConexao.desconhecido:
        if (naRede == true) {
          return const _Situacao(
            'Você está na rede da UpDown',
            'Sua conexão agora passa pela internet UpDown.',
            Icons.wifi_rounded,
            NocTokens.sucesso,
          );
        }
        if (naRede == false) {
          return const _Situacao(
            'Você não está na rede da UpDown',
            'Esta conexão sai por outra rede — pode ser o 4G ou o Wi-Fi de outro lugar.',
            Icons.public_rounded,
            NocTokens.atencao,
            alerta: true,
          );
        }
        return _Situacao(
          'Não deu para saber se é Wi-Fi ou 4G',
          c.verificando
              ? 'Conferindo por onde sua conexão sai…'
              : 'Por aqui o aparelho não conta qual rede está em uso. Confira no ícone '
                  'de Wi-Fi do seu celular.',
          Icons.wifi_find_rounded,
          cores.onSurfaceVariant,
        );
    }
  }
}
