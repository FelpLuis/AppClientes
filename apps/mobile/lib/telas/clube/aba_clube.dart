import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../dados/contratos.g.dart';
import '../../estado/clube_estado.dart';
import '../../nucleo/tema.dart';
import '../comum/widgets.dart';
import 'folha_cupom.dart';

/// Rótulos das categorias, em português e no plural que a pessoa fala.
const _rotuloDaCategoria = {
  ConsultaDoClubeCategoria.alimentacao: 'Comer',
  ConsultaDoClubeCategoria.saude: 'Saúde',
  ConsultaDoClubeCategoria.pet: 'Pet',
  ConsultaDoClubeCategoria.academia: 'Academia',
  ConsultaDoClubeCategoria.otica: 'Ótica',
  ConsultaDoClubeCategoria.beleza: 'Beleza',
  ConsultaDoClubeCategoria.construcao: 'Construção',
  ConsultaDoClubeCategoria.hortifruti: 'Hortifrúti',
};

const _iconeDaCategoria = {
  ConsultaDoClubeCategoria.alimentacao: Icons.local_pizza_outlined,
  ConsultaDoClubeCategoria.saude: Icons.medical_services_outlined,
  ConsultaDoClubeCategoria.pet: Icons.pets_outlined,
  ConsultaDoClubeCategoria.academia: Icons.fitness_center_outlined,
  ConsultaDoClubeCategoria.otica: Icons.visibility_outlined,
  ConsultaDoClubeCategoria.beleza: Icons.content_cut_outlined,
  ConsultaDoClubeCategoria.construcao: Icons.handyman_outlined,
  ConsultaDoClubeCategoria.hortifruti: Icons.eco_outlined,
};

/// O Clube de Cupons (§10).
///
/// A aba abre em "Ofertas" e não em "Meus cupons": quem chega aqui está procurando
/// desconto novo, não conferindo o que já pegou. O cupom resgatado fica a um toque de
/// distância, na outra aba, com o número de cupons válidos no rótulo.
class AbaClube extends StatefulWidget {
  const AbaClube({super.key});

  @override
  State<AbaClube> createState() => _AbaClubeState();
}

class _AbaClubeState extends State<AbaClube> with SingleTickerProviderStateMixin {
  late final TabController _abas = TabController(length: 2, vsync: this);
  final _busca = TextEditingController();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) context.read<ClubeEstado>().carregar();
    });
  }

  @override
  void dispose() {
    _abas.dispose();
    _busca.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final estado = context.watch<ClubeEstado>();
    final validos = estado.cupons.where((c) => c.resgatadoEm == null).length;

    return Column(
      children: [
        CabecalhoDaAba(
          titulo: 'Clube de Cupons',
          subtitulo: 'Descontos no comércio da cidade para quem é UpDown.',
          acao: const SeloDemo(),
          // As abas em pílula dentro do navy, como o "Atual | Histórico" do modelo.
          rodape: Container(
            padding: const EdgeInsets.all(4),
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(14),
            ),
            child: TabBar(
              controller: _abas,
              unselectedLabelColor: Colors.white.withValues(alpha: 0.8),
              tabs: [
                const Tab(text: 'Ofertas', height: 40),
                Tab(text: validos > 0 ? 'Meus cupons ($validos)' : 'Meus cupons', height: 40),
              ],
            ),
          ),
        ),
        Expanded(
          child: TabBarView(
            controller: _abas,
            children: [
              _Ofertas(busca: _busca),
              const _MeusCupons(),
            ],
          ),
        ),
      ],
    );
  }
}

class _Ofertas extends StatelessWidget {
  const _Ofertas({required this.busca});

  final TextEditingController busca;

  @override
  Widget build(BuildContext context) {
    final estado = context.watch<ClubeEstado>();

    return RefreshIndicator(
      onRefresh: estado.carregar,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
        children: [
          const _FaixaDeVantagens(),
          const SizedBox(height: 16),
          TextField(
            controller: busca,
            onSubmitted: estado.buscar,
            textInputAction: TextInputAction.search,
            decoration: InputDecoration(
              hintText: 'Buscar parceiro ou oferta',
              prefixIcon: const Icon(Icons.search),
              suffixIcon: busca.text.isEmpty
                  ? null
                  : IconButton(
                      icon: const Icon(Icons.close),
                      onPressed: () {
                        busca.clear();
                        estado.buscar('');
                      },
                    ),
              isDense: true,
            ),
          ),
          const SizedBox(height: 12),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                _Chip(
                  rotulo: 'Todas',
                  icone: Icons.apps,
                  ativa: estado.categoria == null,
                  onTap: () => estado.filtrarPor(null),
                ),
                for (final c in ConsultaDoClubeCategoria.values)
                  _Chip(
                    rotulo: _rotuloDaCategoria[c] ?? c.valor,
                    icone: _iconeDaCategoria[c] ?? Icons.local_offer_outlined,
                    ativa: estado.categoria == c,
                    onTap: () => estado.filtrarPor(c),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          if (estado.erro != null) FaixaDeErro(mensagem: estado.erro!, aoTentar: estado.carregar),
          if (estado.carregando && estado.ofertas.isEmpty)
            const Padding(
              padding: EdgeInsets.only(top: 48),
              child: Center(child: CircularProgressIndicator()),
            ),
          if (!estado.carregando && estado.ofertas.isEmpty && estado.erro == null)
            const Padding(
              padding: EdgeInsets.only(top: 32),
              child: EstadoVazio(
                icone: Icons.search_off,
                titulo: 'Nada por aqui',
                descricao: 'Nenhuma oferta com esse filtro. Tente outra categoria.',
              ),
            ),
          for (final oferta in estado.ofertas) _CartaoDeOferta(oferta: oferta),
        ],
      ),
    );
  }
}

/// A faixa roxa do modelo: "Mais vantagens para você!".
class _FaixaDeVantagens extends StatelessWidget {
  const _FaixaDeVantagens();

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(18, 16, 14, 16),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [Color(0xFF5B2BC9), Color(0xFF8A3FD1)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(NocTokens.raio),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Mais vantagens para você!',
                  style: TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 4),
                Text(
                  'Descontos e benefícios exclusivos nos parceiros da UpDown.',
                  style: TextStyle(
                    color: Colors.white.withValues(alpha: 0.85),
                    fontSize: 12.5,
                    height: 1.35,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 12),
          Container(
            width: 52,
            height: 52,
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.16),
              borderRadius: BorderRadius.circular(14),
            ),
            child: const Icon(Icons.confirmation_number_rounded, color: Colors.white, size: 30),
          ),
        ],
      ),
    );
  }
}

class _Chip extends StatelessWidget {
  const _Chip({
    required this.rotulo,
    required this.icone,
    required this.ativa,
    required this.onTap,
  });

  final String rotulo;
  final IconData icone;
  final bool ativa;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: FilterChip(
        selected: ativa,
        onSelected: (_) => onTap(),
        avatar: Icon(
          icone,
          size: 18,
          color: ativa ? Theme.of(context).colorScheme.onPrimary : Theme.of(context).colorScheme.primary,
        ),
        label: Text(rotulo),
      ),
    );
  }
}

class _CartaoDeOferta extends StatelessWidget {
  const _CartaoDeOferta({required this.oferta});

  final OfertaDoClube oferta;

  @override
  Widget build(BuildContext context) {
    final cores = Theme.of(context).colorScheme;
    final estado = context.watch<ClubeEstado>();
    final resgatando = estado.resgatando == oferta.id;

    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: CartaoTocavel(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                IconeEmCaixa(
                  _iconeDaCategoria[ConsultaDoClubeCategoria.deJson(oferta.categoria.valor)] ??
                      Icons.local_offer_outlined,
                  cor: NocTokens.atalhoLaranja,
                  tamanho: 46,
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        oferta.parceiro,
                        style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                      ),
                      Text(
                        oferta.titulo,
                        style: TextStyle(color: cores.onSurfaceVariant, fontSize: 13),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                  decoration: BoxDecoration(
                    color: NocTokens.atalhoLaranja.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    oferta.selo,
                    style: const TextStyle(
                      color: NocTokens.atalhoLaranja,
                      fontWeight: FontWeight.w800,
                      fontSize: 13,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            // A cota que resta aparece no cartão, e não só quando acaba: "restam 3"
            // é o que faz a pessoa resgatar hoje em vez de semana que vem.
            Row(
              children: [
                Icon(Icons.schedule, size: 15, color: cores.onSurfaceVariant),
                const SizedBox(width: 4),
                Text(
                  'até ${_data(oferta.terminaEm)}',
                  style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant),
                ),
                if (oferta.restantes != null) ...[
                  const SizedBox(width: 12),
                  Icon(Icons.confirmation_number_outlined,
                      size: 15, color: cores.onSurfaceVariant),
                  const SizedBox(width: 4),
                  Text(
                    oferta.restantes == 0 ? 'esgotado' : 'restam ${oferta.restantes}',
                    style: TextStyle(
                      fontSize: 12,
                      color: oferta.restantes! <= 5 ? cores.error : cores.onSurfaceVariant,
                      fontWeight: oferta.restantes! <= 5 ? FontWeight.bold : FontWeight.normal,
                    ),
                  ),
                ],
              ],
            ),
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              child: oferta.podeResgatar
                  ? FilledButton(
                      onPressed: resgatando ? null : () => _resgatar(context),
                      child: resgatando
                          ? const SizedBox(
                              height: 18,
                              width: 18,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Text('Resgatar cupom'),
                    )
                  : OutlinedButton(
                      onPressed: oferta.cupomId == null ? null : () => _verCupom(context),
                      child: Text(_motivo(oferta)),
                    ),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _resgatar(BuildContext context) async {
    final estado = context.read<ClubeEstado>();

    // As regras da oferta aparecem ANTES do resgate, não depois: elas mudam por
    // parceiro ("de segunda a quinta", "não vale para controlados") e descobrir isso
    // no balcão é o que transforma um benefício em reclamação.
    final aceitou = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (_) => _Regras(oferta: oferta),
    );
    if (aceitou != true || !context.mounted) return;

    final r = await estado.resgatar(oferta.id);
    if (!context.mounted) return;

    if (r.cupom != null) {
      await mostrarCupom(context, r.cupom!);
    } else if (r.recusa != null) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(r.recusa!)));
    }
  }

  void _verCupom(BuildContext context) {
    final estado = context.read<ClubeEstado>();
    final cupom = estado.cupons.where((c) => c.id == oferta.cupomId).firstOrNull;
    if (cupom != null) mostrarCupom(context, cupom);
  }
}

String _motivo(OfertaDoClube o) => switch (o.impedimento) {
      OfertaDoClubeImpedimento.jaResgatou => 'Ver meu cupom',
      OfertaDoClubeImpedimento.cotaEsgotada => 'Cupons esgotados',
      OfertaDoClubeImpedimento.ofertaEncerrada => 'Oferta encerrada',
      OfertaDoClubeImpedimento.contratoInativo => 'Só para contrato ativo',
      null => 'Indisponível',
    };

class _Regras extends StatelessWidget {
  const _Regras({required this.oferta});

  final OfertaDoClube oferta;

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.fromLTRB(
          20,
          20,
          20,
          20 + MediaQuery.of(context).viewInsets.bottom,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(oferta.parceiro, style: const TextStyle(fontWeight: FontWeight.bold)),
            const SizedBox(height: 4),
            Text(
              oferta.titulo,
              style: Theme.of(context).textTheme.titleLarge,
            ),
            const SizedBox(height: 16),
            const Text('Regras desta oferta', style: TextStyle(fontWeight: FontWeight.bold)),
            const SizedBox(height: 6),
            Text(oferta.regrasMd),
            const SizedBox(height: 20),
            SizedBox(
              width: double.infinity,
              child: FilledButton(
                onPressed: () => Navigator.of(context).pop(true),
                child: const Text('Li e quero o cupom'),
              ),
            ),
            TextButton(
              onPressed: () => Navigator.of(context).pop(false),
              child: const Text('Agora não'),
            ),
          ],
        ),
      ),
    );
  }
}

class _MeusCupons extends StatelessWidget {
  const _MeusCupons();

  @override
  Widget build(BuildContext context) {
    final estado = context.watch<ClubeEstado>();

    if (estado.cupons.isEmpty) {
      return const EstadoVazio(
        icone: Icons.confirmation_number_outlined,
        titulo: 'Nenhum cupom ainda',
        descricao: 'Resgate uma oferta na aba ao lado. O código e o QR ficam aqui.',
      );
    }

    return RefreshIndicator(
      onRefresh: estado.carregar,
      child: ListView.builder(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
        itemCount: estado.cupons.length,
        itemBuilder: (_, i) {
          final c = estado.cupons[i];
          final usado = c.resgatadoEm != null;
          return Card(
            margin: const EdgeInsets.only(bottom: 10),
            clipBehavior: Clip.antiAlias,
            child: ListTile(
              onTap: () => mostrarCupom(context, c),
              leading: IconeEmCaixa(
                usado ? Icons.check_circle : Icons.qr_code_2,
                cor: usado ? Theme.of(context).colorScheme.onSurfaceVariant : null,
              ),
              title: Text(
                c.parceiro,
                style: TextStyle(
                  fontWeight: FontWeight.bold,
                  decoration: usado ? TextDecoration.lineThrough : null,
                ),
              ),
              subtitle: Text(
                usado
                    ? 'usado em ${_data(c.resgatadoEm!)}'
                    : '${c.selo} · vale até ${_data(c.expiraEm)}',
              ),
              trailing: usado ? null : const Icon(Icons.chevron_right),
            ),
          );
        },
      ),
    );
  }
}

String _data(DateTime quando) {
  final d = quando.toLocal();
  return '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')}';
}
