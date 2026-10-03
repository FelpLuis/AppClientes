import { describe, expect, it } from 'vitest';
import { chamadaDoOpa } from './opa.service';
import { nomeNoOpa, textoDoOpa, textoParaOpa } from './texto';

describe('texto do Opa para o app', () => {
  it('troca <br> por quebra de linha e tira as marcas', () => {
    expect(textoDoOpa('Agradeço pela confiança na <b>UPDOWN</b>. 💙<br><br>Até logo')).toBe(
      'Agradeço pela confiança na UPDOWN. 💙\n\nAté logo',
    );
  });

  it('decodifica entidades sem abrir HTML de novo', () => {
    expect(textoDoOpa('a &amp; b &lt;script&gt; &#233; &#x1F44B; &nbsp;fim')).toBe('a & b <script> é 👋  fim');
  });

  it('mantém o menu do robô legível', () => {
    expect(textoDoOpa('Já é nosso cliente?\n1 - Sim\n2 - Não')).toBe('Já é nosso cliente?\n1 - Sim\n2 - Não');
  });

  it('vazio continua vazio', () => {
    expect(textoDoOpa(null)).toBe('');
    expect(textoDoOpa('<br><br>')).toBe('');
  });
});

describe('texto do app para o Opa', () => {
  it('avisa do anexo, que ainda não atravessa', () => {
    expect(textoParaOpa('segue a foto', 1)).toBe(
      'segue a foto\n\n📎 O cliente enviou um anexo pelo app (veja no console do app).',
    );
    expect(textoParaOpa(null, 2)).toBe('📎 O cliente enviou 2 anexos pelo app (veja no console do app).');
    expect(textoParaOpa('  ', 0)).toBe('');
  });

  it('o atendente vê o nome e o protocolo do app', () => {
    expect(nomeNoOpa('Maria Souza', '2026000123')).toBe('Maria Souza · App 2026000123');
    expect(nomeNoOpa(' ', 'X')).toBe('Cliente · App X');
  });
});

describe('chamada do Opa', () => {
  // Recorte de uma chamada real (03/10/2026), com dados trocados.
  const real = {
    customerService: {
      _id: '6ac10c5f8c8cd6df884eaf32',
      canal_cliente: '592a90a5-98f5-44a8-a3cf-4612ab402e7a',
      protocolo: 'UPD2026367833',
      id_user: { _id: '6ac10c5f8c8cd6df884eaf2a', nome: 'Fulano', emails: [] },
    },
    message: {
      _id: '6ac10c618c8cd6df884eb037',
      id_atend: { _id: '5d1642ad4b16a50312cc8f4d', nome: 'UP DOWN' },
      mensagem: 'Seu protocolo é: UPD2026367833',
      tipo: 'menuInterativo',
      objeto: null,
      visivelParaContato: true,
      menusInterativos: { titulo: 'x', opcoes: [{ id: '1', texto: 'Sim' }] },
    },
  };

  it('aceita o formato real, com os campos que não usamos', () => {
    const r = chamadaDoOpa.safeParse(real);
    expect(r.success).toBe(true);
    expect(r.data?.customerService.id_user?._id).toBe('6ac10c5f8c8cd6df884eaf2a');
  });

  it('recusa chamada sem o atendimento ou sem a mensagem', () => {
    expect(chamadaDoOpa.safeParse({ message: real.message }).success).toBe(false);
    expect(chamadaDoOpa.safeParse({ customerService: real.customerService }).success).toBe(false);
  });
});
