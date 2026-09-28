import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:updown_assinante/telas/conversa/compositor.dart';

/// O servidor confere a assinatura do arquivo e recusa quando o tipo declarado não
/// bate. O app declarava `audio/ogg` para tudo — e o Chrome grava WebM e o Android,
/// MP4. Estes casos travam o tipo pelo conteúdo.
void main() {
  Uint8List bytes(List<int> inicio) => Uint8List.fromList([...inicio, ...List.filled(32, 0)]);

  test('AAC do Android (contêiner MP4) vira audio/mp4', () {
    expect(mimeDoAudio(bytes([0, 0, 0, 0x1c, 0x66, 0x74, 0x79, 0x70])), 'audio/mp4');
  });

  test('Opus do Chrome (WebM) vira audio/webm, não audio/ogg', () {
    expect(mimeDoAudio(bytes([0x1a, 0x45, 0xdf, 0xa3])), 'audio/webm');
  });

  test('Opus do Firefox (Ogg) vira audio/ogg', () {
    expect(mimeDoAudio(bytes([0x4f, 0x67, 0x67, 0x53])), 'audio/ogg');
  });

  test('formato desconhecido não é enviado', () {
    expect(mimeDoAudio(bytes([0x00, 0x01, 0x02, 0x03])), isNull);
    expect(mimeDoAudio(Uint8List(0)), isNull);
  });
}
