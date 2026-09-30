import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../dados/api.dart';
import '../../dados/contratos.g.dart';
import '../../estado/autoatendimento_estado.dart';
import '../../estado/chamados_estado.dart';
import '../../estado/conexao_estado.dart';
import '../../estado/servicos_estado.dart';
import '../../estado/velocidade_estado.dart';
import '../../estado/sessao_estado.dart';
import '../../nucleo/formatos.dart';
import '../../nucleo/tema.dart';
import '../casco.dart';
import '../comum/widgets.dart';
import '../conteudo/tela_planos.dart';
import '../conversa/tela_conversa.dart';
import '../ferramentas/tela_autoatendimento.dart';
import '../indicacao/tela_indicacao.dart';
import '../sorteio/tela_sorteio.dart';
import '../financeiro/tela_faturas.dart';
import '../rede/cartao_meu_wifi.dart';
import '../rede/cartoes_da_home.dart';
import '../rede/tela_velocidade.dart';
import 'cartao_campanhas.dart';

/// A home (§13.2).
///
/// No topo navy, a saudação com a situação da conexão e a grade de atalhos coloridos
/// ("Resolver sozinho" e "Faturas" primeiro: são o motivo mais comum de alguém abrir o
/// app de um provedor). Logo abaixo, as campanhas ativas publicadas pelo painel —
/// aviso de manutenção é a primeira coisa que o cliente precisa ver se a rede dele vai
/// parar.
///
/// Depois, na ordem das perguntas de quem abre o app: "estou mesmo no Wi-Fi?" (Meu
/// Wi-Fi), "caiu para todo mundo?" (Downdetector), "quanto está chegando?"
/// (velocidade) e, por último, o que é vantagem (sorteio).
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
      // Os logos com status no cartão "Caiu para todo mundo?".
      context.read<ServicosEstado>().carregar();
    });
  }

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final sessao = context.watch<SessaoEstado>();
    final chamados = context.watch<ChamadosEstado>();
    final abertos = chamados.abertos;

    // Ícones da barra de status claros: o topo da home é navy nos dois temas.
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: RefreshIndicator(
        onRefresh: () async {
          await Future.wait([
            chamados.carregar(),
            context.read<ConexaoEstado>().atualizar(),
            context.read<AutoatendimentoEstado>().carregar(),
            context.read<ServicosEstado>().carregar(),
          ]);
        },
        child: ListView(
          padding: const EdgeInsets.only(bottom: 32),
          children: [
            _Topo(sessao: sessao),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 20, 16, 0),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  // Campanhas do painel web (sorteio, marketing, manutenção). Some
                  // sozinho quando não há nenhuma no ar.
                  if (chamados.campanhas.isNotEmpty) ...[
                    const CartaoDeCampanhas(),
                    const SizedBox(height: 20),
                  ],

                  if (abertos.isNotEmpty) ...[
                    _ConversasEmAndamento(chamados: abertos),
                    const SizedBox(height: 20),
                  ],

                  const _TituloDaSecao('Sua conexão'),
                  const CartaoMeuWifi(),
                  const SizedBox(height: 12),
                  const CartaoDoDowndetector(),
                  const SizedBox(height: 12),
                  const CartaoDeVelocidade(),
                  const SizedBox(height: 24),
                  const _TituloDaSecao('Vantagens'),
                  const _CartaoDeSorteio(),
                  const SizedBox(height: 20),
                  Row(
                    children: [
                      Icon(Icons.verified_user_outlined, size: 15, color: cores.onSurfaceVariant),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'Toda ação sensível fica registrada. Você pode pedir o histórico '
                          'completo a qualquer momento.',
                          style: TextStyle(fontSize: 11, color: cores.onSurfaceVariant, height: 1.4),
                        ),
                      ),
                    ],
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

class _TituloDaSecao extends StatelessWidget {
  const _TituloDaSecao(this.texto);

  final String texto;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(left: 2, bottom: 10),
        child: Semantics(
          header: true,
          child: Text(
            texto,
            style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
          ),
        ),
      );
}

/// O topo navy da home: saudação, situação da conexão, plano e a grade de atalhos.
///
/// Vai de ponta a ponta, por baixo da barra de status (o casco tira o SafeArea de
/// cima nesta aba), e o recuo do entalhe vem daqui.
class _Topo extends StatelessWidget {
  const _Topo({required this.sessao});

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
    final topo = MediaQuery.paddingOf(context).top;

    return Container(
      padding: EdgeInsets.fromLTRB(16, topo + 16, 16, 20),
      decoration: const BoxDecoration(
        gradient: NocTokens.gradienteMarca,
        borderRadius: BorderRadius.vertical(bottom: Radius.circular(28)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 48,
                height: 48,
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.14),
                  shape: BoxShape.circle,
                  border: Border.all(color: Colors.white.withValues(alpha: 0.35)),
                ),
                child: Icon(
                  sessao.ehEmpresa ? Icons.storefront_rounded : Icons.person_rounded,
                  color: Colors.white,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '$saudacao, ${sessao.primeiroNome}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 20,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'Bem-vindo ao app da UpDown.',
                      style: TextStyle(color: Colors.white.withValues(alpha: 0.78), fontSize: 12.5),
                    ),
                  ],
                ),
              ),
            ],
          ),
          if (sessao.ehEmpresa) ...[
            const SizedBox(height: 12),
            const SeloEmpresarial(),
          ],
          const SizedBox(height: 14),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.10),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: Colors.white.withValues(alpha: 0.16)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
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
          ),
          const SizedBox(height: 16),
          const _GradeDeAtalhos(),
        ],
      ),
    );
  }
}

/// A grade colorida: o caminho mais curto para tudo o que o app faz.
///
/// Nenhum atalho abre conversa nova (decisão de 25/09/2026): "Atendimento" leva à
/// aba das conversas, onde o cliente escolhe o assunto. "Resolver sozinho" é o
/// primeiro de propósito — quem abre o app porque a internet caiu tem que ver
/// "reiniciar o aparelho" sem procurar.
class _GradeDeAtalhos extends StatelessWidget {
  const _GradeDeAtalhos();

  void _abrir(BuildContext context, Widget tela) =>
      Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => tela));

  @override
  Widget build(BuildContext context) {
    final naoLidas = context.watch<ChamadosEstado>().naoLidas;
    final api = context.read<Api>();

    final atalhos = [
      AtalhoColorido(
        icone: Icons.build_rounded,
        rotulo: 'Resolver sozinho',
        descricao: 'Reiniciar o aparelho, trocar o nome e a senha do Wi-Fi e desbloquear '
            'o sinal, sem falar com ninguém',
        cor: NocTokens.atalhoVerde,
        aoTocar: () => _abrir(context, const TelaAutoatendimento()),
      ),
      AtalhoColorido(
        icone: Icons.receipt_long_rounded,
        rotulo: 'Faturas e pagamento',
        descricao: 'Segunda via do boleto e PIX',
        cor: NocTokens.atalhoAzul,
        aoTocar: () => _abrir(context, const TelaFaturas()),
      ),
      AtalhoColorido(
        icone: Icons.headset_mic_rounded,
        rotulo: 'Atendimento',
        descricao: 'Suas conversas com a UpDown',
        cor: NocTokens.atalhoRoxo,
        contador: naoLidas,
        aoTocar: () => Casco.irParaAba(context, Casco.abaAtendimento),
      ),
      AtalhoColorido(
        icone: Icons.local_offer_rounded,
        rotulo: 'Clube de Cupons',
        descricao: 'Descontos no comércio da cidade',
        cor: NocTokens.atalhoLaranja,
        aoTocar: () => Casco.irParaAba(context, Casco.abaClube),
      ),
      AtalhoColorido(
        icone: Icons.speed_rounded,
        rotulo: 'Velocidade',
        descricao: 'Medir a velocidade da internet',
        cor: NocTokens.atalhoAzulMedio,
        aoTocar: () => _abrir(context, const TelaVelocidade()),
      ),
      AtalhoColorido(
        icone: Icons.dashboard_customize_rounded,
        rotulo: 'Planos e serviços',
        descricao: 'Comparar velocidades e falar com vendas',
        cor: NocTokens.atalhoMarinho,
        aoTocar: () => _abrir(context, TelaPlanos(api: api)),
      ),
      AtalhoColorido(
        icone: Icons.emoji_events_rounded,
        rotulo: 'Sorteios',
        descricao: 'Seus bilhetes e como conferir o resultado',
        cor: NocTokens.atalhoVioleta,
        aoTocar: () => _abrir(context, TelaSorteio(api: api)),
      ),
      AtalhoColorido(
        icone: Icons.volunteer_activism_rounded,
        rotulo: 'Indique e ganhe',
        descricao: 'Seu código e o crédito das indicações',
        cor: NocTokens.atalhoVermelho,
        aoTocar: () => _abrir(context, TelaIndicacao(api: api)),
      ),
    ];

    return LayoutBuilder(
      builder: (context, limites) {
        const vao = 10.0;
        // Duas colunas no celular, como no modelo; quatro em tela larga (tablet, web).
        final colunas = limites.maxWidth >= 560 ? 4 : 2;
        // Linha a linha, com IntrinsicHeight: se um nome quebrar em duas linhas (tela
        // estreita, fonte grande), o vizinho cresce junto e a grade não fica torta.
        return Column(
          children: [
            for (var i = 0; i < atalhos.length; i += colunas) ...[
              if (i > 0) const SizedBox(height: vao),
              IntrinsicHeight(
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    for (var j = i; j < i + colunas; j++) ...[
                      if (j > i) const SizedBox(width: vao),
                      Expanded(child: j < atalhos.length ? atalhos[j] : const SizedBox()),
                    ],
                  ],
                ),
              ),
            ],
          ],
        );
      },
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
              elevation: NocTokens.elevacao(cores),
              shadowColor: NocTokens.corDaSombra,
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
                    border: Border.all(color: NocTokens.borda(cores)),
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
          border: Border.all(color: NocTokens.borda(cores)),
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
