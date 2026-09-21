import 'package:flutter_test/flutter_test.dart';
import 'package:updown_assinante/nucleo/documento.dart';

void main() {
  group('máscara do documento', () {
    test('formata CPF conforme digita', () {
      expect(Documento.formatar('529'), '529');
      expect(Documento.formatar('529982'), '529.982');
      expect(Documento.formatar('52998224725'), '529.982.247-25');
    });

    test('vira máscara de CNPJ ao passar de 11 dígitos', () {
      expect(Documento.formatar('11222333000181'), '11.222.333/0001-81');
    });

    test('ignora o que não é dígito', () {
      expect(Documento.formatar('529.982.247-25'), '529.982.247-25');
      expect(Documento.apenasDigitos('529.982.247-25'), '52998224725');
    });
  });

  group('dígito verificador', () {
    test('aceita CPF válido', () {
      expect(Documento.valido('529.982.247-25'), isTrue);
      expect(Documento.valido('11144477735'), isTrue);
    });

    test('recusa CPF com dígito trocado', () {
      expect(Documento.valido('529.982.247-26'), isFalse);
    });

    test('recusa sequência repetida', () {
      // Passa na conta do dígito verificador, mas não existe na vida real.
      expect(Documento.valido('111.111.111-11'), isFalse);
      expect(Documento.valido('11111111111111'), isFalse);
    });

    test('aceita CNPJ válido e recusa adulterado', () {
      expect(Documento.valido('11.222.333/0001-81'), isTrue);
      expect(Documento.valido('11.222.333/0001-82'), isFalse);
    });

    test('recusa tamanho fora de 11 e 14', () {
      expect(Documento.valido('123'), isFalse);
      expect(Documento.valido('529982247250'), isFalse);
    });

    test('reconhece CNPJ pelo comprimento', () {
      expect(Documento.ehCnpj('11222333000181'), isTrue);
      expect(Documento.ehCnpj('52998224725'), isFalse);
    });
  });
}
