import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../dados/contratos.g.dart';
import '../../estado/clube_estado.dart';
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
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  'Clube de vantagens',
                  style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                        fontWeight: FontWeight.bold,
                      ),
                ),
              ),
              const SeloDemo(),
            ],
          ),
        ),
        TabBar(
          controller: _abas,
          tabs: [
            const Tab(text: 'Ofertas'),
            Tab(text: validos > 0 ? 'Meus cupons ($validos)' : 'Meus cupons'),
          ],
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
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
        children: [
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
              border: const OutlineInputBorder(),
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
        avatar: Icon(icone, size: 18),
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

    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                CircleAvatar(
                  backgroundColor: cores.primaryContainer,
                  child: Icon(
                    _iconeDaCategoria[ConsultaDoClubeCategoria.deJson(oferta.categoria.valor)] ??
                        Icons.local_offer_outlined,
                    color: cores.onPrimaryContainer,
                  ),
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
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                  decoration: BoxDecoration(
                    color: cores.primary,
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Text(
                    oferta.selo,
                    style: TextStyle(
                      color: cores.onPrimary,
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
            child: ListTile(
              onTap: () => mostrarCupom(context, c),
              leading: Icon(
                usado ? Icons.check_circle : Icons.qr_code_2,
                color: usado
                    ? Theme.of(context).colorScheme.onSurfaceVariant
                    : Theme.of(context).colorScheme.primary,
                size: 32,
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
