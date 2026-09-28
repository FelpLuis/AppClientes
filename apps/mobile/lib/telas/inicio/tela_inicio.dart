import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../dados/api.dart';
import '../../dados/contratos.g.dart';
import '../../estado/autoatendimento_estado.dart';
import '../../estado/chamados_estado.dart';
import '../../estado/conexao_estado.dart';
import '../../estado/velocidade_estado.dart';
import '../../estado/sessao_estado.dart';
import '../../nucleo/formatos.dart';
import '../../nucleo/tema.dart';
import '../comum/widgets.dart';
import '../conversa/tela_conversa.dart';
import '../ferramentas/tela_autoatendimento.dart';
import '../sorteio/tela_sorteio.dart';
import '../financeiro/tela_faturas.dart';
import '../rede/cartao_meu_wifi.dart';
import '../rede/cartoes_da_home.dart';
import 'cartao_campanhas.dart';

/// A home (§13.2).
///
/// Logo abaixo da saudação, as campanhas ativas publicadas pelo painel (sorteio,
/// marketing e aviso de manutenção) — aviso de manutenção é a primeira coisa que o
/// cliente precisa ver se a rede dele vai parar.
///
/// De cima para baixo, na ordem das perguntas de quem abre o app de um provedor:
/// "estou mesmo no Wi-Fi?" (Meu Wi-Fi), "caiu para todo mundo?" (Downdetector), "quanto está chegando?" (velocidade), "dá para
/// resolver sem ligar?" (resolver sozinho), "quanto devo?" (faturas) e, por último,
/// o que é vantagem (sorteio).
class TelaInicio extends StatefulWidget {
  const TelaInicio({super.key});

  @override
  State<TelaInicio> createState() => _TelaInicioState();
}

class _TelaInicioState extends State<TelaInicio> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      context.read<ChamadosEstado>().carregar();
      context.read<VelocidadeEstado>().carregar();
      context.read<ConexaoEstado>().iniciar();
      // Contrato (plano) e estado do aparelho, para o cabeçalho.
      context.read<AutoatendimentoEstado>().carregar();
    });
  }

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final sessao = context.watch<SessaoEstado>();
    final chamados = context.watch<ChamadosEstado>();
    final abertos = chamados.abertos;

    return RefreshIndicator(
      onRefresh: () async {
        await Future.wait([
          chamados.carregar(),
          context.read<ConexaoEstado>().atualizar(),
          context.read<AutoatendimentoEstado>().carregar(),
        ]);
      },
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
        children: [
          _Cabecalho(sessao: sessao),
          const SizedBox(height: 16),

          // Campanhas do painel web (sorteio, marketing, manutenção). Some sozinho
          // quando não há nenhuma no ar — por isso o espaço vem de dentro dele.
          if (chamados.campanhas.isNotEmpty) ...[
            const CartaoDeCampanhas(),
            const SizedBox(height: 20),
          ],

          if (abertos.isNotEmpty) ...[
            _ConversasEmAndamento(chamados: abertos),
            const SizedBox(height: 20),
          ],

          const CartaoMeuWifi(),
          const SizedBox(height: 12),
          const CartaoDoDowndetector(),
          const SizedBox(height: 12),
          const CartaoDeVelocidade(),
          const SizedBox(height: 12),
          const _CartaoDeAutoatendimento(),
          const SizedBox(height: 12),
          const _CartaoDeFaturas(),
          const SizedBox(height: 12),
          const _CartaoDeSorteio(),
          const SizedBox(height: 20),
          Row(
            children: [
              Icon(Icons.verified_user_outlined, size: 15, color: cores.onSurfaceVariant),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'Toda ação sensível fica registrada. Você pode pedir o histórico completo '
                  'a qualquer momento.',
                  style: TextStyle(fontSize: 11, color: cores.onSurfaceVariant, height: 1.4),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _Cabecalho extends StatelessWidget {
  const _Cabecalho({required this.sessao});

  final SessaoEstado sessao;

  @override
  Widget build(BuildContext context) {
    final autoatendimento = context.watch<AutoatendimentoEstado>();
    final contrato = autoatendimento.contrato;
    final hora = DateTime.now().hour;
    final saudacao = hora < 12
        ? 'Bom dia'
        : hora < 18
            ? 'Boa tarde'
            : 'Boa noite';

    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [NocTokens.brandNavy, NocTokens.brandVivid],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(NocTokens.raio),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Wrap(
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 10,
            runSpacing: 8,
            children: [
              Text(
                '$saudacao, ${sessao.primeiroNome}',
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 20,
                  fontWeight: FontWeight.w800,
                ),
              ),
              if (sessao.ehEmpresa) const SeloEmpresarial(),
            ],
          ),
          const SizedBox(height: 8),
          _SituacaoDaConexao(estado: autoatendimento),
          if (contrato != null) ...[
            const SizedBox(height: 6),
            Row(
              children: [
                Icon(Icons.speed_rounded, size: 15, color: Colors.white.withValues(alpha: 0.75)),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Plano ${contrato.plano}',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(color: Colors.white.withValues(alpha: 0.85), fontSize: 12.5),
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

/// A situação da conexão no cabeçalho, no lugar do documento: é a primeira coisa que
/// quem abre o app de um provedor quer saber.
///
/// LOS e "sem energia" só aparecem quando o IXC diz o motivo (a OLT distingue; o ACS
/// não). Sem isso, fica "sem conexão" — melhor que mandar o cliente para a tomada
/// quando o problema é a fibra.
class _SituacaoDaConexao extends StatelessWidget {
  const _SituacaoDaConexao({required this.estado});

  final AutoatendimentoEstado estado;

  @override
  Widget build(BuildContext context) {
    final aparelho = estado.aparelho;
    // API sem `situacao` (versão anterior) ainda diz se está no ar.
    final situacao = aparelho == null
        ? null
        : aparelho.situacao ??
            (aparelho.online
                ? StatusDoAparelhoSituacao.online
                : StatusDoAparelhoSituacao.offline);
    final (Color cor, String texto) = switch (situacao) {
      StatusDoAparelhoSituacao.online => (NocTokens.sucesso, 'Conexão online'),
      StatusDoAparelhoSituacao.semSinal => (NocTokens.danger500, 'Sem sinal na fibra (LOS)'),
      StatusDoAparelhoSituacao.semEnergia => (const Color(0xFFF59E0B), 'Aparelho sem energia'),
      StatusDoAparelhoSituacao.offline => (NocTokens.danger500, 'Aparelho sem conexão'),
      null when estado.erroDoAparelho != null || estado.erro != null =>
        (Colors.white54, 'Não deu para consultar a conexão agora'),
      null => (Colors.white54, 'Verificando sua conexão...'),
    };

    return Semantics(
      label: 'Situação da conexão: $texto',
      excludeSemantics: true,
      child: Row(
        children: [
          Container(
            width: 9,
            height: 9,
            decoration: BoxDecoration(color: cor, shape: BoxShape.circle),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              texto,
              style: TextStyle(
                color: Colors.white.withValues(alpha: 0.95),
                fontSize: 13.5,
                fontWeight: FontWeight.w700,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _ConversasEmAndamento extends StatelessWidget {
  const _ConversasEmAndamento({required this.chamados});

  final List<Chamado> chamados;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          chamados.length == 1 ? 'Sua conversa em aberto' : 'Suas conversas em aberto',
          style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 10),
        for (final c in chamados.take(3))
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Material(
              color: cores.surface,
              borderRadius: BorderRadius.circular(14),
              child: InkWell(
                borderRadius: BorderRadius.circular(14),
                onTap: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(builder: (_) => TelaConversa(chamado: c)),
                ),
                child: Container(
                  constraints: const BoxConstraints(minHeight: NocTokens.alvoMinimo),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: cores.outline),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              c.assunto ?? _rotuloDoCanal(c.canal),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontWeight: FontWeight.w700),
                            ),
                            const SizedBox(height: 3),
                            Text(
                              '${c.protocolo} · ${Formatos.quando(c.abertoEm)}',
                              style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant),
                            ),
                          ],
                        ),
                      ),
                      if (c.naoLidas > 0)
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                          decoration: BoxDecoration(
                            color: cores.primary,
                            borderRadius: BorderRadius.circular(999),
                          ),
                          child: Text(
                            '${c.naoLidas}',
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 12,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                      const SizedBox(width: 6),
                      Icon(Icons.chevron_right_rounded, color: cores.onSurfaceVariant),
                    ],
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }

  static String _rotuloDoCanal(Canal canal) => switch (canal) {
        Canal.suporte => 'Minha internet',
        Canal.financeiro => 'Financeiro',
        Canal.vendas => 'Mudar de plano',
        Canal.sac => 'Fale com a diretoria',
        Canal.indicacoes => 'Indique e ganhe',
        Canal.cancelamento => 'Cancelamento',
      };
}

/// A porta do autoatendimento, na home.
///
/// Fica **acima** dos canais e logo abaixo do teste de velocidade de propósito: a tese
/// do projeto é que o cliente resolve sozinho, e o caminho para isso não pode estar
/// escondido dentro do Perfil. Quem abre o app porque a internet caiu tem que ver
/// "reiniciar o aparelho" sem procurar.
class _CartaoDeAutoatendimento extends StatelessWidget {
  const _CartaoDeAutoatendimento();

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;

    return Semantics(
      button: true,
      label: 'Resolver sozinho. Reiniciar o aparelho, trocar o nome e a senha do '
          'Wi-Fi e desbloquear o sinal, sem falar com ninguém.',
      child: Material(
        color: cores.surface,
        borderRadius: BorderRadius.circular(NocTokens.raio),
        child: InkWell(
          borderRadius: BorderRadius.circular(NocTokens.raio),
          onTap: () => Navigator.of(context).push(
            MaterialPageRoute<void>(builder: (_) => const TelaAutoatendimento()),
          ),
          child: Container(
            constraints: const BoxConstraints(minHeight: NocTokens.alvoMinimo),
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(NocTokens.raio),
              border: Border.all(color: cores.outline),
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
                        color: cores.primaryContainer,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Icon(Icons.build_rounded, color: cores.onPrimaryContainer),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'Resolver sozinho',
                            style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                          ),
                          const SizedBox(height: 3),
                          Text(
                            'Sem ligar, sem esperar na fila.',
                            style: TextStyle(fontSize: 12.5, color: cores.onSurfaceVariant),
                          ),
                        ],
                      ),
                    ),
                    Icon(Icons.chevron_right_rounded, color: cores.onSurfaceVariant),
                  ],
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    _Etiqueta(icone: Icons.restart_alt_rounded, texto: 'Reiniciar aparelho'),
                    _Etiqueta(icone: Icons.wifi_password_rounded, texto: 'Senha do Wi-Fi'),
                    _Etiqueta(icone: Icons.lock_open_rounded, texto: 'Desbloquear sinal'),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _Etiqueta extends StatelessWidget {
  const _Etiqueta({required this.icone, required this.texto});

  final IconData icone;
  final String texto;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: cores.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icone, size: 14, color: cores.onSurfaceVariant),
          const SizedBox(width: 6),
          Text(
            texto,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: cores.onSurfaceVariant,
            ),
          ),
        ],
      ),
    );
  }
}

/// Cartão do sorteio (§13.2).
///
/// Os dados vêm do banco: se não houver sorteio aberto, o cartão diz isso em vez de
/// inventar um. O sorteio só passa a valer de verdade quando a autorização legal sair
/// (§9.3) — até lá ele roda como demonstração, e o selo diz isso na cara.
///
/// Toque abre a tela completa, com bilhetes, contagem regressiva, ganhadores
/// anteriores e o link da verificação pública.
class _CartaoDeSorteio extends StatelessWidget {
  const _CartaoDeSorteio();

  @override
  Widget build(BuildContext context) {
    final sorteio = context.watch<ChamadosEstado>().sorteio;
    final cores = Theme.of(context).colorScheme;

    if (sorteio == null) {
      return Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: cores.surfaceContainerHighest,
          borderRadius: BorderRadius.circular(NocTokens.raio),
          border: Border.all(color: cores.outline),
        ),
        child: Row(
          children: [
            Icon(Icons.card_giftcard_rounded, color: cores.onSurfaceVariant),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                'Nenhum sorteio aberto agora. Avisamos por aqui quando o próximo começar.',
                style: TextStyle(fontSize: 13, color: cores.onSurfaceVariant, height: 1.4),
              ),
            ),
          ],
        ),
      );
    }

    return Semantics(
      button: true,
      label: '${sorteio.titulo}. Você tem ${sorteio.bilhetes} '
          '${sorteio.bilhetes == 1 ? 'bilhete' : 'bilhetes'}. '
          'Sorteio em ${Formatos.contagemRegressiva(sorteio.sorteioEm)}.',
      child: InkWell(
        onTap: () => Navigator.of(context).push(
          MaterialPageRoute<void>(
            builder: (_) => TelaSorteio(api: context.read<Api>()),
          ),
        ),
        borderRadius: BorderRadius.circular(NocTokens.raio),
        child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          gradient: const LinearGradient(
            colors: [Color(0xFF3B1E7A), NocTokens.brandPurple],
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
                const Text('🎁', style: TextStyle(fontSize: 20)),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    sorteio.titulo,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      color: Colors.white,
                      fontWeight: FontWeight.w800,
                      fontSize: 16,
                    ),
                  ),
                ),
                const SeloDemo(),
              ],
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                _Pastilha(
                  icone: Icons.confirmation_number_outlined,
                  texto: sorteio.bilhetes == 1 ? '1 bilhete' : '${sorteio.bilhetes} bilhetes',
                ),
                const SizedBox(width: 8),
                _Pastilha(
                  icone: Icons.schedule_rounded,
                  texto: 'Sorteio em ${Formatos.contagemRegressiva(sorteio.sorteioEm)}',
                ),
              ],
            ),
            if (sorteio.bilhetes == 0) ...[
              const SizedBox(height: 10),
              Text(
                'Para concorrer, mantenha a fatura em dia e o app instalado.',
                style: TextStyle(
                  color: Colors.white.withValues(alpha: 0.85),
                  fontSize: 12,
                  height: 1.4,
                ),
              ),
            ],
            const SizedBox(height: 10),
            Row(
              children: [
                Text(
                  'Ver bilhetes e como conferir',
                  style: TextStyle(
                    color: Colors.white.withValues(alpha: 0.9),
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                const SizedBox(width: 4),
                Icon(
                  Icons.chevron_right,
                  size: 16,
                  color: Colors.white.withValues(alpha: 0.9),
                ),
              ],
            ),
          ],
        ),
        ),
      ),
    );
  }
}

class _Pastilha extends StatelessWidget {
  const _Pastilha({required this.icone, required this.texto});

  final IconData icone;
  final String texto;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.18),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icone, size: 14, color: Colors.white),
          const SizedBox(width: 6),
          Text(
            texto,
            style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w600),
          ),
        ],
      ),
    );
  }
}

/// Atalho da home para pagar: é o motivo mais comum de alguém abrir o app de um
/// provedor, e não pode ficar escondido dentro de outro menu.
class _CartaoDeFaturas extends StatelessWidget {
  const _CartaoDeFaturas();

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;

    return Semantics(
      button: true,
      label: 'Faturas e pagamento. Segunda via do boleto e PIX.',
      child: Material(
        color: cores.surface,
        borderRadius: BorderRadius.circular(NocTokens.raio),
        child: InkWell(
          borderRadius: BorderRadius.circular(NocTokens.raio),
          onTap: () => Navigator.of(context).push(
            MaterialPageRoute<void>(builder: (_) => const TelaFaturas()),
          ),
          child: Container(
            constraints: const BoxConstraints(minHeight: NocTokens.alvoMinimo),
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(NocTokens.raio),
              border: Border.all(color: cores.outline),
            ),
            child: Row(
              children: [
                Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(
                    color: cores.primaryContainer,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Icon(Icons.receipt_long_rounded, color: cores.onPrimaryContainer),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'Faturas e pagamento',
                        style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        '2ª via do boleto e PIX.',
                        style: TextStyle(fontSize: 12.5, color: cores.onSurfaceVariant),
                      ),
                    ],
                  ),
                ),
                Icon(Icons.chevron_right_rounded, color: cores.onSurfaceVariant),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
