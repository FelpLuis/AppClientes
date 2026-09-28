import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../dados/contratos.g.dart';
import '../../dados/erros.dart';
import '../../estado/autoatendimento_estado.dart';
import '../../estado/chamados_estado.dart';
import '../../nucleo/formatos.dart';
import '../../nucleo/tema.dart';
import '../comum/widgets.dart';
import 'dialogo_reiniciar.dart';
import 'folha_liberacao.dart';
import 'folha_senha_wifi.dart';
import '../financeiro/tela_faturas.dart';

/// Resolver sozinho (§7).
///
/// A tese que sustenta o investimento é que o cliente resolve o problema dele sem
/// consumir atendente. A API já fazia isso desde a sessão 4; esta tela é onde ele
/// toca.
///
/// Duas regras que valem para as três ações:
///
///  - **Nada executa sem confirmação explícita** (invariante 8). Reiniciar derruba a
///    internet da casa, trocar a senha derruba todos os aparelhos conectados e o
///    desbloqueio gasta o desbloqueio de confiança do IXC. Em nenhum caso um toque
///    só resolve.
///  - **O que vai acontecer é dito antes, não depois.** O saldo de liberações aparece
///    antes de o cliente pedir; o tempo de queda aparece antes de ele reiniciar.
class TelaAutoatendimento extends StatefulWidget {
  const TelaAutoatendimento({super.key});

  @override
  State<TelaAutoatendimento> createState() => _TelaAutoatendimentoState();
}

class _TelaAutoatendimentoState extends State<TelaAutoatendimento> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      context.read<AutoatendimentoEstado>().carregar();
    });
  }

  /// O chamado de suporte já aberto, se houver.
  ///
  /// Quando existe, o resultado da ação vira mensagem de sistema dentro da conversa —
  /// que é onde o cliente vai procurar depois, e onde o atendente vê o que já foi
  /// tentado antes de sugerir a mesma coisa. Quando não existe, a ação roda sozinha:
  /// abrir um chamado só para registrar consumiria justamente o atendente que esta
  /// tela existe para poupar.
  String? get _chamadoDeSuporte => context
      .read<ChamadosEstado>()
      .abertos
      .where((c) => c.canal == Canal.suporte)
      .firstOrNull
      ?.id;

  Future<void> _reiniciar() async {
    final estado = context.read<AutoatendimentoEstado>();
    final confirmou = await mostrarDialogoDeReinicio(context);
    if (confirmou != true || !mounted) return;

    try {
      await estado.reiniciar(chamadoId: _chamadoDeSuporte);
    } on ErroDaApi catch (e) {
      if (!mounted) return;
      _avisar(e.mensagem);
    }
  }

  Future<void> _configurarWifi() async {
    final estado = context.read<AutoatendimentoEstado>();
    final mudanca = await mostrarFolhaDeWifi(context, carregar: estado.lerWifi);
    if (mudanca == null || !mounted) return;

    try {
      await estado.configurarWifi(
        novaSenha: mudanca.novaSenha,
        novoSsid24: mudanca.novoSsid24,
        novoSsid5: mudanca.novoSsid5,
        chamadoId: _chamadoDeSuporte,
      );
    } on ErroDaApi catch (e) {
      if (!mounted) return;
      _avisar(e.mensagem);
    }
  }

  Future<void> _liberar() async {
    final estado = context.read<AutoatendimentoEstado>();
    final saldo = estado.saldo;
    if (saldo == null) return;

    final confirmou = await mostrarFolhaDeLiberacao(context, saldo);
    if (confirmou != true || !mounted) return;

    try {
      final concedida = await estado.pedirLiberacao(chamadoId: _chamadoDeSuporte);
      if (!mounted) return;
      await showDialog<void>(
        context: context,
        builder: (c) => AlertDialog(
          icon: const Icon(Icons.check_circle_rounded, color: NocTokens.sucesso, size: 40),
          title: const Text('Sinal liberado'),
          content: Text(
            'Sua internet volta em alguns minutos e fica ativa até '
            '${Formatos.quando(concedida.expiraEm)}.',
          ),
          actions: [
            FilledButton(
              onPressed: () => Navigator.of(c).pop(),
              child: const Text('Entendi'),
            ),
          ],
        ),
      );
    } on ErroDaApi catch (e) {
      if (!mounted) return;
      _avisar(e.mensagem);
    }
  }

  void _avisar(String mensagem) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(mensagem)));
  }

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final estado = context.watch<AutoatendimentoEstado>();

    return Scaffold(
      appBar: AppBar(title: const Text('Resolver sozinho')),
      body: SafeArea(
        child: estado.carregando && !estado.temContrato
            ? const Center(child: CircularProgressIndicator())
            : estado.erro != null
                ? EstadoVazio(
                    icone: Icons.wifi_find_outlined,
                    titulo: 'Não conseguimos abrir suas ferramentas',
                    descricao: estado.erro!,
                    acao: FilledButton(
                      onPressed: estado.carregar,
                      child: const Text('Tentar de novo'),
                    ),
                  )
                : RefreshIndicator(
                    onRefresh: estado.carregar,
                    child: ListView(
                      padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
                      children: [
                        _CartaoDoAparelho(estado: estado),
                        if (estado.emAndamento != null) ...[
                          const SizedBox(height: 14),
                          _CartaoDeProgresso(
                            acao: estado.emAndamento!,
                            noChamado: estado.chamadoDaAcao != null,
                            aoFechar: estado.limparAcao,
                          ),
                        ],
                        const SizedBox(height: 22),
                        Text(
                          'O que você pode resolver agora',
                          style: Theme.of(context)
                              .textTheme
                              .titleMedium
                              ?.copyWith(fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'Sem ligar, sem esperar na fila.',
                          style: TextStyle(fontSize: 13, color: cores.onSurfaceVariant),
                        ),
                        const SizedBox(height: 14),
                        _CartaoDeAcao(
                          icone: Icons.restart_alt_rounded,
                          titulo: 'Reiniciar o aparelho',
                          descricao: 'Resolve a maior parte das quedas e da lentidão. '
                              'A internet cai por cerca de dois minutos.',
                          aoTocar: estado.ocupado ? null : _reiniciar,
                          impedimento:
                              estado.ocupado ? 'Espere a ação em andamento terminar.' : null,
                        ),
                        const SizedBox(height: 12),
                        _CartaoDeAcao(
                          icone: Icons.wifi_password_rounded,
                          titulo: 'Nome e senha do Wi-Fi',
                          descricao: 'Veja o nome e a senha atuais e troque os dois. Os '
                              'aparelhos conectados vão precisar entrar de novo.',
                          aoTocar: estado.ocupado ? null : _configurarWifi,
                          impedimento:
                              estado.ocupado ? 'Espere a ação em andamento terminar.' : null,
                        ),
                        const SizedBox(height: 12),
                        _CartaoDeAcao(
                          icone: Icons.receipt_long_rounded,
                          titulo: 'Faturas e pagamento',
                          descricao: '2ª via do boleto e PIX para pagar agora.',
                          aoTocar: () => Navigator.of(context).push(
                            MaterialPageRoute<void>(builder: (_) => const TelaFaturas()),
                          ),
                        ),
                        const SizedBox(height: 12),
                        _CartaoDeLiberacao(estado: estado, aoPedir: _liberar),
                        const SizedBox(height: 22),
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Icon(Icons.verified_user_outlined,
                                size: 15, color: cores.onSurfaceVariant),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                'Cada ação aqui fica registrada com autor, horário e '
                                'resultado. Nem nós podemos alterar esse registro depois.',
                                style: TextStyle(
                                  fontSize: 11,
                                  color: cores.onSurfaceVariant,
                                  height: 1.4,
                                ),
                              ),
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

/// O estado do aparelho, com o selo DEMO porque o GenieACS aqui é adaptador falso.
class _CartaoDoAparelho extends StatelessWidget {
  const _CartaoDoAparelho({required this.estado});

  final AutoatendimentoEstado estado;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final contrato = estado.contrato;
    final aparelho = estado.aparelho;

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
          Row(
            children: [
              const Icon(Icons.router_rounded, color: Colors.white),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  aparelho?.modelo ?? 'Seu aparelho',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    color: Colors.white,
                    fontWeight: FontWeight.w800,
                    fontSize: 16,
                  ),
                ),
              ),
              if (aparelho?.simulado ?? true) const SeloDemo(),
            ],
          ),
          const SizedBox(height: 12),
          if (estado.erroDoAparelho != null)
            _AparelhoForaDeAlcance(
              mensagem: estado.erroDoAparelho!,
              aoTentarDeNovo: estado.recarregarAparelho,
            )
          else if (aparelho == null)
            const _LinhaClara(texto: 'Consultando seu aparelho...')
          else ...[
            Row(
              children: [
                Container(
                  width: 9,
                  height: 9,
                  decoration: BoxDecoration(
                    color: aparelho.online ? NocTokens.sucesso : NocTokens.danger500,
                    shape: BoxShape.circle,
                  ),
                ),
                const SizedBox(width: 8),
                Text(
                  aparelho.online ? 'Aparelho conectado' : 'Aparelho fora do ar',
                  style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600),
                ),
              ],
            ),
            const SizedBox(height: 8),
            _LinhaClara(
              texto: aparelho.ssid == null
                  ? 'Visto ${Formatos.quando(aparelho.ultimaVezVistoEm).toLowerCase()}'
                  : 'Rede ${aparelho.ssid} · visto '
                      '${Formatos.quando(aparelho.ultimaVezVistoEm).toLowerCase()}',
            ),
            if (aparelho.sinalDbm != null)
              _LinhaClara(texto: 'Sinal ${aparelho.sinalDbm} dBm'),
          ],
          if (contrato != null) ...[
            const SizedBox(height: 12),
            Divider(color: Colors.white.withValues(alpha: 0.18), height: 1),
            const SizedBox(height: 12),
            _LinhaClara(
              texto: '${contrato.plano} · ${contrato.velocidadeDownMbps} Mbps',
            ),
            if (contrato.enderecoResumido != null)
              _LinhaClara(texto: contrato.enderecoResumido!),
            if (contrato.inadimplente)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                  decoration: BoxDecoration(
                    color: cores.errorContainer,
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    contrato.diasEmAtraso == 1
                        ? 'Fatura em atraso há 1 dia'
                        : 'Fatura em atraso há ${contrato.diasEmAtraso} dias',
                    style: TextStyle(
                      color: cores.onErrorContainer,
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ),
          ],
        ],
      ),
    );
  }
}

class _AparelhoForaDeAlcance extends StatelessWidget {
  const _AparelhoForaDeAlcance({required this.mensagem, required this.aoTentarDeNovo});

  final String mensagem;
  final Future<void> Function() aoTentarDeNovo;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _LinhaClara(texto: mensagem),
        const SizedBox(height: 6),
        TextButton.icon(
          onPressed: aoTentarDeNovo,
          icon: const Icon(Icons.refresh_rounded, size: 18, color: Colors.white),
          label: const Text('Tentar de novo', style: TextStyle(color: Colors.white)),
          style: TextButton.styleFrom(padding: EdgeInsets.zero),
        ),
      ],
    );
  }
}

class _LinhaClara extends StatelessWidget {
  const _LinhaClara({required this.texto});

  final String texto;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 3),
      child: Text(
        texto,
        style: TextStyle(color: Colors.white.withValues(alpha: 0.9), fontSize: 13, height: 1.4),
      ),
    );
  }
}

/// O progresso da ação, do pedido até o resultado.
///
/// Estado sempre visível (§13.1): o cliente que reiniciou o aparelho está olhando
/// para a tela justamente porque a internet dele caiu. Uma tela parada aqui seria
/// lida como "travou".
class _CartaoDeProgresso extends StatelessWidget {
  const _CartaoDeProgresso({
    required this.acao,
    required this.noChamado,
    required this.aoFechar,
  });

  final AcaoNoAparelho acao;
  final bool noChamado;
  final VoidCallback aoFechar;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final emCurso =
        acao.status == StatusDaAcao.queued || acao.status == StatusDaAcao.running;
    final deuCerto = acao.status == StatusDaAcao.done;

    final (IconData icone, Color cor, String titulo, String texto) = switch (acao.status) {
      StatusDaAcao.queued => (
          Icons.schedule_rounded,
          cores.primary,
          '${acao.descricao}: na fila',
          'Recebemos seu pedido e ele já está na fila.',
        ),
      StatusDaAcao.running => (
          Icons.sync_rounded,
          cores.primary,
          '${acao.descricao}: em andamento',
          acao.acao == AcaoDeAparelho.reboot
              ? 'Estamos falando com o seu aparelho. A internet cai por cerca de '
                  'dois minutos e volta sozinha.'
              : 'Estamos falando com o seu aparelho.',
        ),
      StatusDaAcao.done => (
          Icons.check_circle_rounded,
          NocTokens.sucesso,
          '${acao.descricao}: pronto',
          acao.acao == AcaoDeAparelho.reboot
              ? 'Seu aparelho reiniciou. Se a internet ainda não voltou, espere mais '
                  'um minuto antes de tentar outra coisa.'
              : 'A senha nova já está valendo. Reconecte seus aparelhos com ela.',
        ),
      StatusDaAcao.failed || StatusDaAcao.timeout => (
          Icons.error_outline_rounded,
          cores.error,
          '${acao.descricao}: não deu certo',
          acao.erro ?? 'Não conseguimos falar com o seu aparelho agora.',
        ),
    };

    return Semantics(
      liveRegion: true,
      label: '$titulo. $texto',
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: cores.surface,
          borderRadius: BorderRadius.circular(NocTokens.raio),
          border: Border.all(color: cor.withValues(alpha: 0.5)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                if (emCurso)
                  SizedBox(
                    width: 20,
                    height: 20,
                    child: CircularProgressIndicator(strokeWidth: 2.5, color: cor),
                  )
                else
                  Icon(icone, color: cor, size: 22),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    titulo,
                    style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                  ),
                ),
                if (!emCurso)
                  IconButton(
                    onPressed: aoFechar,
                    icon: const Icon(Icons.close_rounded, size: 18),
                    tooltip: 'Fechar aviso',
                  ),
              ],
            ),
            const SizedBox(height: 8),
            Text(texto, style: TextStyle(color: cores.onSurfaceVariant, height: 1.45)),
            if (deuCerto && noChamado) ...[
              const SizedBox(height: 8),
              Row(
                children: [
                  Icon(Icons.forum_outlined, size: 14, color: cores.onSurfaceVariant),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      'O registro também foi para a sua conversa com o suporte.',
                      style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant),
                    ),
                  ),
                ],
              ),
            ],
            Text(
              'Pedido ${Formatos.quando(acao.pedidoEm).toLowerCase()}',
              style: TextStyle(fontSize: 11, color: cores.onSurfaceVariant),
            ),
          ],
        ),
      ),
    );
  }
}

class _CartaoDeAcao extends StatelessWidget {
  const _CartaoDeAcao({
    required this.icone,
    required this.titulo,
    required this.descricao,
    required this.aoTocar,
    this.impedimento,
  });

  final IconData icone;
  final String titulo;
  final String descricao;
  final VoidCallback? aoTocar;

  /// Por que o botão está desligado. Botão cinza sem explicação vira chamado no SAC.
  final String? impedimento;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final ligado = aoTocar != null;

    return Semantics(
      button: true,
      enabled: ligado,
      label: '$titulo. $descricao${impedimento == null ? '' : ' $impedimento'}',
      child: Material(
        color: cores.surface,
        borderRadius: BorderRadius.circular(NocTokens.raio),
        child: InkWell(
          onTap: aoTocar,
          borderRadius: BorderRadius.circular(NocTokens.raio),
          child: Container(
            constraints: const BoxConstraints(minHeight: NocTokens.alvoMinimo),
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(NocTokens.raio),
              border: Border.all(color: cores.outline),
            ),
            child: Opacity(
              opacity: ligado ? 1 : 0.55,
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    width: 42,
                    height: 42,
                    decoration: BoxDecoration(
                      color: cores.primaryContainer,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Icon(icone, color: cores.onPrimaryContainer),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(titulo,
                            style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
                        const SizedBox(height: 4),
                        Text(
                          descricao,
                          style: TextStyle(
                            fontSize: 13,
                            height: 1.4,
                            color: cores.onSurfaceVariant,
                          ),
                        ),
                        if (impedimento != null) ...[
                          const SizedBox(height: 6),
                          Text(
                            impedimento!,
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                              color: cores.primary,
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                  if (ligado)
                    Icon(Icons.chevron_right_rounded, color: cores.onSurfaceVariant),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// A liberação de 48 h, com o saldo **antes** do pedido (§4.3).
///
/// Mostrar o contador antes evita a frustração de pedir e ouvir não — que vira
/// chamado no SAC, não economia. Quando o cliente não pode pedir, o motivo aparece
/// escrito, não como botão cinza.
class _CartaoDeLiberacao extends StatelessWidget {
  const _CartaoDeLiberacao({required this.estado, required this.aoPedir});

  final AutoatendimentoEstado estado;
  final VoidCallback aoPedir;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final saldo = estado.saldo;
    if (saldo == null) return const SizedBox.shrink();

    final ativa = saldo.ativaAte != null && saldo.ativaAte!.isAfter(DateTime.now());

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
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                  color: cores.primaryContainer,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(Icons.hourglass_bottom_rounded, color: cores.onPrimaryContainer),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Desbloquear o sinal',
                      style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Para quando o contrato foi bloqueado e você precisa de tempo para pagar.',
                      style:
                          TextStyle(fontSize: 13, height: 1.4, color: cores.onSurfaceVariant),
                    ),
                  ],
                ),
              ),
              if (saldo.simulado) const SeloDemo(),
            ],
          ),
          const SizedBox(height: 12),

          // A situação vem do IXC na hora. É ela que responde a pergunta que o cliente
          // traz quando abre este cartão: "estou bloqueado?".
          _SituacaoDoContrato(bloqueado: saldo.bloqueado, liberadoAte: ativa ? saldo.ativaAte : null),
          const SizedBox(height: 10),

          // Sem contador de liberações: quem manda no limite é o IXC, e um número do
          // app que o IXC não respeita só confunde. O motivo aparece quando o contrato
          // está bloqueado e mesmo assim não dá para pedir agora (carência, por
          // exemplo) — "bloqueado" e "liberado" o quadro de cima já diz.
          if (saldo.bloqueado && !ativa && !saldo.podePedir && saldo.motivo != null)
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: cores.surfaceContainerHighest,
                borderRadius: BorderRadius.circular(12),
              ),
              // Só o motivo: a política já escreve a data dentro dele ("A próxima
              // liberação fica disponível em 30/09").
              child: Text(
                saldo.motivo!,
                style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant, height: 1.4),
              ),
            ),

          if (saldo.podePedir) ...[
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              child: FilledButton.icon(
                onPressed: aoPedir,
                icon: const Icon(Icons.lock_open_rounded),
                label: const Text('Desbloquear meu sinal agora'),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// "Contrato bloqueado" ou "Internet liberada", com cor que dá para ler de longe.
class _SituacaoDoContrato extends StatelessWidget {
  const _SituacaoDoContrato({required this.bloqueado, this.liberadoAte});

  final bool bloqueado;
  final DateTime? liberadoAte;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final cor = bloqueado ? cores.error : NocTokens.sucesso;
    final titulo = bloqueado ? 'Contrato bloqueado' : 'Internet liberada';
    final detalhe = bloqueado
        ? 'Seu sinal está suspenso. Você pode desbloquear agora e pagar depois.'
        : liberadoAte != null
            ? 'Desbloqueado até ${Formatos.quando(liberadoAte!)}.'
            : 'Seu contrato está em dia com o sinal. Não há nada para desbloquear.';

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: cor.withValues(alpha: 0.10),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: cor.withValues(alpha: 0.45)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(bloqueado ? Icons.lock_rounded : Icons.check_circle_rounded, color: cor, size: 22),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(titulo, style: TextStyle(fontWeight: FontWeight.w800, color: cor)),
                const SizedBox(height: 2),
                Text(detalhe, style: TextStyle(fontSize: 12, height: 1.4, color: cores.onSurfaceVariant)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
