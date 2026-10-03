import { describe, expect, it } from 'vitest';
import { chamadaDoOpa } from './opa.service';
import { avisoDeArquivoGrande, nomeDoArquivoParaOpa, nomeNoOpa, textoDoOpa, urlDoArquivoDoOpa } from './texto';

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
  it('dá nome ao arquivo pelo protocolo e pelo tipo', () => {
    expect(nomeDoArquivoParaOpa('2026000123', 1, 'image/jpeg')).toBe('app-2026000123-1.jpg');
    expect(nomeDoArquivoParaOpa('X', 2, 'application/x-desconhecido')).toBe('app-X-2.bin');
  });

  it('avisa quando o arquivo não cabe no Webchat', () => {
    expect(avisoDeArquivoGrande('video/mp4', 25 * 1024 * 1024)).toContain('25,0 MB');
  });

  it('baixa o arquivo do Opa pelo mesmo endereço do widget', () => {
    expect(urlDoArquivoDoOpa('https://opa.x', { _id: 'abc', signature: 's1', local: 'arquivos/a.png' })).toBe(
      'https://opa.x/atendente/services/download/down/abc?signature=s1',
    );
    expect(
      urlDoArquivoDoOpa('https://opa.x', { _id: 'abc', signature: 's1', local: 'https://cdn.x/file/a.png' }),
    ).toBe('https://cdn.x/down/a.png');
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

  it('aceita anexo do atendente como o socket mostrou', () => {
    const r = chamadaDoOpa.safeParse({
      ...real,
      message: {
        ...real.message,
        tipo: 'midia',
        mensagem: undefined,
        objeto: {
          _id: '6ac111d32f3512340f246b7c',
          nome: 'Arquivo.png',
          local: 'arquivos/2026-10/03/fc04c7c8.png',
          tipo: 'image/png',
          size: 105,
          signature: '4dd3784d',
        },
      },
    });
    expect(r.success).toBe(true);
    expect(typeof r.data?.message.objeto).toBe('object');
  });

  it('recusa chamada sem o atendimento ou sem a mensagem', () => {
    expect(chamadaDoOpa.safeParse({ message: real.message }).success).toBe(false);
    expect(chamadaDoOpa.safeParse({ customerService: real.customerService }).success).toBe(false);
  });
});
