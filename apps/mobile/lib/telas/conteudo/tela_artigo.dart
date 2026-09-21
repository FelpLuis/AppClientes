import 'package:flutter/material.dart';

import '../../dados/api.dart';
import '../../dados/contratos.g.dart';
import '../../dados/erros.dart';
import '../comum/widgets.dart';

/// Um artigo do manual, com "isto resolveu seu problema?" (§11).
///
/// O voto negativo pede um comentário, o positivo não. É onde está a informação que
/// vale: "não resolveu" sozinho não diz o que faltava, e é justamente esse texto que
/// alimenta a base da IA na sessão 6 — e a fila de quem escreve o manual.
class TelaArtigo extends StatefulWidget {
  const TelaArtigo({super.key, required this.api, required this.slug});

  final Api api;
  final String slug;

  @override
  State<TelaArtigo> createState() => _TelaArtigoState();
}

class _TelaArtigoState extends State<TelaArtigo> {
  ArtigoDoManual? _artigo;
  String? _erro;
  bool _carregando = true;
  bool _votando = false;

  @override
  void initState() {
    super.initState();
    _carregar();
  }

  Future<void> _carregar() async {
    try {
      final a = await widget.api.artigo(widget.slug);
      if (mounted) setState(() => (_artigo = a, _erro = null, _carregando = false));
    } on ErroDaApi catch (e) {
      if (mounted) setState(() => (_erro = e.mensagem, _carregando = false));
    } catch (_) {
      if (mounted) setState(() => (_erro = 'Não deu para abrir o artigo.', _carregando = false));
    }
  }

  Future<void> _votar(bool util) async {
    String? comentario;

    if (!util) {
      comentario = await showDialog<String>(
        context: context,
        builder: (_) => const _PerguntaOQueFaltou(),
      );
      // Cancelou o diálogo: não registra voto nenhum. Registrar um "não resolveu"
      // vazio encheria a fila de quem escreve o manual com linhas sem conteúdo.
      if (comentario == null) return;
    }

    setState(() => _votando = true);
    try {
      final a = await widget.api.votarNoArtigo(
        widget.slug,
        util: util,
        comentario: comentario?.isEmpty == true ? null : comentario,
      );
      if (mounted) setState(() => (_artigo = a, _votando = false));
    } catch (_) {
      if (mounted) setState(() => _votando = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final a = _artigo;
    final cores = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(title: Text(a?.titulo ?? 'Manual')),
      body: _carregando
          ? const Center(child: CircularProgressIndicator())
          : a == null
              ? Padding(
                  padding: const EdgeInsets.all(24),
                  child: FaixaDeErro(mensagem: _erro ?? 'Não deu certo.', aoTentar: _carregar),
                )
              : ListView(
                  padding: const EdgeInsets.fromLTRB(20, 20, 20, 32),
                  children: [
                    Text(
                      a.titulo,
                      style: Theme.of(context)
                          .textTheme
                          .headlineSmall
                          ?.copyWith(fontWeight: FontWeight.bold),
                    ),
                    const SizedBox(height: 8),
                    Text(a.resumo, style: TextStyle(color: cores.onSurfaceVariant)),
                    const Divider(height: 32),
                    // Markdown cru, sem renderizador: o conteúdo usa títulos, listas e
                    // tabelas simples, e o texto continua legível. Trazer um pacote de
                    // Markdown só para negritar palavra é peso no app do cliente.
                    Text(a.corpoMd ?? '', style: const TextStyle(height: 1.55)),
                    const SizedBox(height: 32),
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          children: [
                            const Text(
                              'Isto resolveu seu problema?',
                              style: TextStyle(fontWeight: FontWeight.bold),
                            ),
                            const SizedBox(height: 12),
                            if (a.meuVoto == null)
                              Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  OutlinedButton.icon(
                                    onPressed: _votando ? null : () => _votar(true),
                                    icon: const Icon(Icons.thumb_up_outlined, size: 18),
                                    label: const Text('Sim'),
                                  ),
                                  const SizedBox(width: 12),
                                  OutlinedButton.icon(
                                    onPressed: _votando ? null : () => _votar(false),
                                    icon: const Icon(Icons.thumb_down_outlined, size: 18),
                                    label: const Text('Não'),
                                  ),
                                ],
                              )
                            else
                              Column(
                                children: [
                                  Text(
                                    a.meuVoto!
                                        ? 'Obrigado! Que bom que ajudou.'
                                        : 'Obrigado. Vamos melhorar este texto.',
                                    style: TextStyle(color: cores.primary),
                                  ),
                                  TextButton(
                                    onPressed: _votando ? null : () => _votar(!a.meuVoto!),
                                    child: const Text('Mudar minha resposta'),
                                  ),
                                ],
                              ),
                            const SizedBox(height: 8),
                            Text(
                              '${a.uteis} acharam útil · ${a.naoUteis} não',
                              style: TextStyle(fontSize: 12, color: cores.onSurfaceVariant),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
    );
  }
}

class _PerguntaOQueFaltou extends StatefulWidget {
  const _PerguntaOQueFaltou();

  @override
  State<_PerguntaOQueFaltou> createState() => _PerguntaOQueFaltouState();
}

class _PerguntaOQueFaltouState extends State<_PerguntaOQueFaltou> {
  final _texto = TextEditingController();

  @override
  void dispose() {
    _texto.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('O que faltou?'),
      content: TextField(
        controller: _texto,
        maxLines: 3,
        maxLength: 400,
        autofocus: true,
        decoration: const InputDecoration(
          hintText: 'Conte com suas palavras — é o que a gente usa para reescrever.',
          border: OutlineInputBorder(),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Cancelar'),
        ),
        FilledButton(
          onPressed: () => Navigator.of(context).pop(_texto.text.trim()),
          child: const Text('Enviar'),
        ),
      ],
    );
  }
}
