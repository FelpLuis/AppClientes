import { Injectable } from '@nestjs/common';
import type { EventoDeAuditoria, LinhaDoTempoDeAuditoria } from '@updown/contracts';
import { verificarCadeia, type RegistroAuditoria } from '@updown/db';
import type { Ator } from '../comum/contexto';
import { exigirClienteNoEscopo } from '../comum/escopo-de-canal';
import { UnidadeDeTrabalho } from '../comum/unidade-de-trabalho';

interface LinhaBruta {
  id: bigint;
  occurred_at: Date;
  actor_kind: RegistroAuditoria['actorKind'];
  actor_id: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  before: unknown;
  after: unknown;
  ip: string | null;
  user_agent: string | null;
  request_id: string;
  prev_hash: Uint8Array;
  hash: Uint8Array;
  autor: string | null;
}

/** Texto em português para cada ação. O console não mostra `trust_release.grant`. */
const RESUMO: Record<string, string> = {
  'auth.otp_requested': 'Pediu código de acesso',
  'auth.otp_failed': 'Errou o código de acesso',
  'auth.login': 'Entrou no app',
  'auth.logout': 'Saiu do app',
  'auth.refresh': 'Renovou a sessão',
  'auth.refresh_reuse_detected': 'Acesso suspeito: sessões encerradas por segurança',
  'staff.login': 'Atendente entrou no console',
  'staff.login_failed': 'Tentativa de login recusada',
  'staff.mfa_enrolled': 'Atendente cadastrou o segundo fator',
  'staff.user_created': 'Criou uma conta do console',
  'staff.user_renamed': 'Corrigiu o nome de uma conta',
  'staff.role_changed': 'Alterou o papel de uma conta',
  'staff.status_changed': 'Alterou o acesso de uma conta',
  'staff.password_reset': 'Redefiniu a senha de uma conta',
  'staff.mfa_reset': 'Zerou o segundo fator de uma conta',
  'staff.user_removed': 'Removeu uma conta do console',
  'ticket.open': 'Abriu um chamado',
  'ticket.close': 'Encerrou o chamado',
  'ticket.assign': 'Assumiu o chamado',
  'ticket.diagnostic': 'Enviou o diagnóstico da conexão do celular',
  'ticket.transcript_sent': 'Recebeu a conversa por e-mail',
  'message.send': 'Enviou mensagem',
  'media.confirmed': 'Enviou um arquivo',
  'media.processed': 'Arquivo liberado após varredura',
  'media.rejected': 'Arquivo recusado: tipo não confere',
  'media.infected': 'Arquivo recusado pela varredura',
  'media.deduplicated': 'Arquivo já existente, reaproveitado',
  'device.reboot': 'Pediu para reiniciar o aparelho',
  'device.wifi_password': 'Trocou a senha do Wi-Fi',
  'device.wifi_ssid': 'Trocou o nome da rede Wi-Fi',
  'device.wifi_read': 'Viu o nome e a senha do Wi-Fi',
  'device.finished': 'Ação no aparelho concluída',
  'device.failed': 'Ação no aparelho falhou',
  'trust_release.grant': 'Recebeu liberação de 48 h',
  'trust_release.denied': 'Liberação de 48 h recusada',
  'doc.reveal': 'Atendente revelou o documento',
  'seed.executado': 'Base de demonstração carregada',
};

/**
 * Linha do tempo de auditoria de um cliente (§5.3).
 *
 * Não basta listar: a tela precisa dizer se a cadeia **fecha**. A verificação roda
 * sobre os eventos carregados e o resultado vai junto — auditoria que ninguém
 * consegue conferir é um log com nome bonito.
 */
@Injectable()
export class AuditoriaService {
  constructor(private readonly uow: UnidadeDeTrabalho) {}

  async doCliente(ator: Ator, customerId: string, limite = 200): Promise<LinhaDoTempoDeAuditoria> {
    return this.uow.executar(ator, async (tx) => {
      // A linha do tempo junta login, chamado, ação no aparelho e liberação de sinal:
      // é a visão mais completa que o console tem de uma pessoa. Quem não atende
      // nenhum chamado dela não tem o que fazer aqui (§6.3).
      //
      // A consulta abaixo roda em SQL cru, e SQL cru não passa pelo `WHERE` que o
      // Prisma monta — a RLS de `audit_log` também não recorta por departamento,
      // porque o evento não tem canal. Então esta é a única barreira desta rota, e
      // por isso ela vem antes da consulta, e não depois.
      await exigirClienteNoEscopo(tx, ator, customerId);

      const linhas = await tx.$queryRawUnsafe<LinhaBruta[]>(CONSULTA, customerId, limite);

      // A verificação precisa da ordem de inserção, não da de exibição.
      const emOrdem = [...linhas].reverse();
      const conferencia = verificarCadeia(emOrdem.map(paraRegistro));

      // Só as quebras de `hash` importam aqui: entre dois eventos deste cliente houve
      // eventos de outros, então `prev_hash` não encadeia dentro do recorte. Quem
      // confere a cadeia inteira é `scripts/verificar-auditoria.ts`.
      const adulterados = conferencia.quebras.filter((q) => q.motivo === 'hash');

      return {
        eventos: linhas.map(paraEvento),
        cadeiaIntegra: adulterados.length === 0,
        elosConferidos: emOrdem.length,
        quebras: adulterados.map((q) => ({
          id: q.id.toString(),
          motivo: 'o conteúdo foi alterado depois de gravado',
        })),
      } satisfies LinhaDoTempoDeAuditoria;
    });
  }
}

/** Tudo o que toca o cliente: ele, os chamados, os contratos, as ações e a mídia. */
const CONSULTA = `
  WITH alvos AS (
    SELECT $1::uuid AS id
    UNION SELECT id FROM tickets WHERE customer_id = $1::uuid
    UNION SELECT id FROM contracts WHERE customer_id = $1::uuid
    UNION SELECT da.id FROM device_actions da
           JOIN contracts c ON c.id = da.contract_id WHERE c.customer_id = $1::uuid
    UNION SELECT tr.id FROM trust_releases tr
           JOIN contracts c ON c.id = tr.contract_id WHERE c.customer_id = $1::uuid
    UNION SELECT m.id FROM media_objects m WHERE m.customer_id = $1::uuid
  )
  SELECT a.id, a.occurred_at, a.actor_kind, a.actor_id, a.action, a.entity,
         a.entity_id, a.before, a.after, host(a.ip) AS ip, a.user_agent,
         a.request_id, a.prev_hash, a.hash,
         COALESCE(s.name, c.name) AS autor
    FROM audit_log a
    LEFT JOIN staff_users s ON s.id = a.actor_id AND a.actor_kind = 'staff'
    LEFT JOIN customers c ON c.id = a.actor_id AND a.actor_kind = 'customer'
   WHERE a.entity_id IN (SELECT id FROM alvos)
   ORDER BY a.id DESC
   LIMIT $2`;

function paraRegistro(l: LinhaBruta): RegistroAuditoria {
  return {
    id: BigInt(l.id),
    occurredAt: new Date(l.occurred_at),
    actorKind: l.actor_kind,
    actorId: l.actor_id,
    action: l.action,
    entity: l.entity,
    entityId: l.entity_id,
    before: l.before ?? null,
    after: l.after ?? null,
    ip: l.ip,
    userAgent: l.user_agent,
    requestId: l.request_id,
    prevHash: Buffer.from(l.prev_hash),
    hash: Buffer.from(l.hash),
  };
}

function paraEvento(l: LinhaBruta): EventoDeAuditoria {
  const autorPadrao =
    l.actor_kind === 'system' ? 'Sistema' : l.actor_kind === 'ai' ? 'Assistente' : 'Desconhecido';

  return {
    id: l.id.toString(),
    ocorridoEm: new Date(l.occurred_at).toISOString(),
    autor: l.autor ?? autorPadrao,
    autorTipo: l.actor_kind,
    acao: l.action,
    entidade: l.entity,
    entidadeId: l.entity_id,
    resumo: RESUMO[l.action] ?? l.action,
    ip: l.ip,
    requestId: l.request_id,
    hash: Buffer.from(l.hash).toString('hex'),
    hashAnterior: Buffer.from(l.prev_hash).toString('hex'),
  };
}
