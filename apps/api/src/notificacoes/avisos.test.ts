import { describe, expect, it } from 'vitest';
import { avisoDeCampanha, avisoDeMensagem, momentoDoAviso } from './avisos';

/**
 * O que toca no celular do assinante: quando a campanha avisa, e o que o aviso diz.
 */

const agora = new Date('2026-09-30T12:00:00Z');
const antes = new Date('2026-09-29T12:00:00Z');
const depois = new Date('2026-10-02T12:00:00Z');

const campanha = {
  id: 'c1',
  publishedAt: antes,
  startsAt: antes,
  endsAt: null as Date | null,
  notifiedAt: null as Date | null,
  deletedAt: null as Date | null,
};

describe('momento do aviso da campanha', () => {
  it('publicada e já começada avisa agora', () => {
    expect(momentoDoAviso(campanha, agora)).toEqual(agora);
  });

  it('agendada avisa no começo, não na publicação', () => {
    expect(momentoDoAviso({ ...campanha, startsAt: depois }, agora)).toEqual(depois);
  });

  it('rascunho, excluída e encerrada não avisam', () => {
    expect(momentoDoAviso({ ...campanha, publishedAt: null }, agora)).toBeNull();
    expect(momentoDoAviso({ ...campanha, deletedAt: antes }, agora)).toBeNull();
    expect(momentoDoAviso({ ...campanha, endsAt: agora }, agora)).toBeNull();
  });

  it('campanha que já avisou não avisa de novo, mesmo editada', () => {
    expect(momentoDoAviso({ ...campanha, notifiedAt: antes }, agora)).toBeNull();
  });
});

describe('aviso de mensagem', () => {
  const base = { token: 't'.repeat(40), chamadoId: 'ch1', protocolo: '2026-000123', anexos: 0 };

  it('leva o nome de quem respondeu e o texto', () => {
    const m = avisoDeMensagem({ ...base, remetenteNome: 'Ana', texto: 'Seu técnico chega às 14h.' });
    expect(m.notification).toEqual({ title: 'Ana · Atendimento UpDown', body: 'Seu técnico chega às 14h.' });
    expect(m.token).toBe(base.token);
    expect(m.data).toEqual({ tipo: 'mensagem', chamadoId: 'ch1', protocolo: '2026-000123' });
  });

  it('uma notificação por conversa, no canal de atendimento, com prioridade alta', () => {
    const m = avisoDeMensagem({ ...base, remetenteNome: null, texto: 'oi' });
    expect(m.android.notification.tag).toBe('chamado-ch1');
    expect(m.android.notification.channel_id).toBe('atendimento');
    expect(m.android.priority).toBe('HIGH');
    expect(m.notification.title).toBe('Atendimento UpDown');
  });

  it('só anexo diz que chegou anexo, não uma bolha vazia', () => {
    const m = avisoDeMensagem({ ...base, remetenteNome: null, texto: null, anexos: 1 });
    expect(m.notification.body).toBe('Enviou um anexo. Toque para ver.');
  });

  it('texto longo é cortado, com reticências', () => {
    const m = avisoDeMensagem({ ...base, remetenteNome: null, texto: 'a'.repeat(500) });
    expect(m.notification.body).toHaveLength(180);
    expect(m.notification.body.endsWith('…')).toBe(true);
  });

  it('todo valor de `data` é texto (o FCM recusa o resto)', () => {
    const m = avisoDeMensagem({ ...base, remetenteNome: null, texto: 'x' });
    for (const v of Object.values(m.data)) expect(typeof v).toBe('string');
  });
});

describe('aviso de campanha', () => {
  const dados = { id: 'c1', tipo: 'marketing', titulo: 'Black Friday', subtitulo: '50% no 1 Giga', imagemUrl: null, endsAt: null };

  it('vai para o tópico de campanhas, no canal de campanhas', () => {
    const m = avisoDeCampanha(dados, agora);
    expect(m.topic).toBe('campanhas');
    expect(m.token).toBeUndefined();
    expect(m.notification).toEqual({ title: 'Black Friday', body: '50% no 1 Giga' });
    expect(m.android.notification.channel_id).toBe('campanhas');
    expect(m.data).toEqual({ tipo: 'campanha', campanhaId: 'c1' });
  });

  it('sem subtítulo usa o texto do tipo', () => {
    const m = avisoDeCampanha({ ...dados, tipo: 'manutencao', subtitulo: null }, agora);
    expect(m.notification.body).toContain('manutenção');
    // Manutenção avisa na hora; marketing não acorda o celular.
    expect(m.android.priority).toBe('HIGH');
    expect(avisoDeCampanha(dados, agora).android.priority).toBe('NORMAL');
  });

  it('leva a imagem quando há', () => {
    const m = avisoDeCampanha({ ...dados, imagemUrl: 'https://s3/img.jpg' }, agora);
    expect(m.notification.image).toBe('https://s3/img.jpg');
  });

  it('celular desligado não recebe depois de a campanha acabar', () => {
    const m = avisoDeCampanha({ ...dados, endsAt: new Date(agora.getTime() + 2 * 3600_000) }, agora);
    expect(m.android.ttl).toBe('7200s');
    expect(avisoDeCampanha(dados, agora).android.ttl).toBe(`${3 * 86400}s`);
  });
});
