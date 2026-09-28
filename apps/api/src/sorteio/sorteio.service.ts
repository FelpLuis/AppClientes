import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type {
  Bilhete,
  GanhadorAnterior,
  ProvaDoSorteio,
  SorteioDetalhado,
  SorteioNaHome,
  SorteioNoConsole,
  StatusSorteio,
  VerificacaoDeSorteio,
} from '@updown/contracts';
import { decryptOptional, encryptField, paraBytes } from '@updown/db';
import { ATOR_SISTEMA, type Ator } from '../comum/contexto';
import { UnidadeDeTrabalho, type Tx } from '../comum/unidade-de-trabalho';
import { config } from '../config/config';
import { ArmazenamentoService } from '../midia/armazenamento.service';
import {
  ALGORITMO,
  conferirSorteio,
  gerarSeed,
  hashDoCommit,
  montarCsv,
  sha256Hex,
  sortear,
} from './motor-do-sorteio';

/** "App ativo" do §9.1: instalação vista nos últimos 30 dias. */
const DIAS_DE_APP_ATIVO = 30;

/**
 * Sorteio verificável (§9).
 *
 * O ciclo tem quatro passos e a ORDEM é o mecanismo, não burocracia:
 *
 *   comprometer → fechar → apurar → revelar
 *
 * Comprometer antes do período impede a empresa de escolher o seed depois de ver quem
 * entrou. Fechar antes de apurar impede acrescentar participante depois de ver o
 * número. Revelar depois de apurar dá a qualquer pessoa como refazer a conta. Trocar
 * dois passos de lugar não deixa o código mais simples — deixa o sorteio sem valor.
 *
 * Cada passo é irreversível de propósito: não existe "refazer a apuração". Se
 * existisse, existiria "apurar até sair um ganhador conveniente".
 */
@Injectable()
export class SorteioService {
  private readonly logger = new Logger('sorteio');

  constructor(
    private readonly uow: UnidadeDeTrabalho,
    private readonly armazenamento: ArmazenamentoService,
  ) {}

  // ------------------------------------------------------------------- app

  async atual(ator: Ator): Promise<SorteioNaHome | null> {
    return this.uow.executar(ator, async (tx) => {
      const sorteio = await this.sorteioVigente(tx);
      if (!sorteio) return null;

      const bilhetes = await tx.raffleEntry.count({ where: { raffleId: sorteio.id } });

      return {
        id: sorteio.id,
        titulo: sorteio.title,
        premio: sorteio.prizeDescription,
        sorteioEm: sorteio.drawAt.toISOString(),
        bilhetes,
        valendo: this.valendo(sorteio),
        motivoSemBilhete:
          bilhetes === 0 ? await this.motivoSemBilhete(tx, ator.customerId) : null,
      } satisfies SorteioNaHome;
    });
  }

  /** A tela do sorteio, com tudo que o §9.4 manda ficar sempre visível. */
  async detalhado(ator: Ator, sorteioId?: string): Promise<SorteioDetalhado | null> {
    return this.uow.executar(ator, async (tx) => {
      const sorteio = sorteioId
        ? await tx.raffle.findFirst({ where: { id: sorteioId, deletedAt: null } })
        : await this.sorteioVigente(tx);
      if (!sorteio) return null;

      const entradas = await tx.raffleEntry.findMany({
        where: { raffleId: sorteio.id },
        orderBy: { ticketNumber: 'asc' },
      });

      // Sem RLS aqui o total ficaria igual aos bilhetes do cliente: a política de
      // raffle_entries filtra por contrato, e o participante quer saber quantos
      // estão concorrendo, não quantos ele tem.
      const participantes = await this.uow
        .executar(ATOR_SISTEMA, (sys) => sys.raffleEntry.count({ where: { raffleId: sorteio.id } }))
        .catch(() => entradas.length);

      const meusBilhetes: Bilhete[] = entradas.map((e) => ({
        numero: Number(e.ticketNumber),
        origem: e.origin === 'indicacao' ? 'indicacao' : 'contrato',
        porQue:
          e.origin === 'indicacao'
            ? 'Bilhete extra pela indicação que virou cliente.'
            : 'Um bilhete por contrato ativo com a fatura em dia.',
      }));

      return {
        id: sorteio.id,
        titulo: sorteio.title,
        premio: sorteio.prizeDescription,
        premioImagemUrl: sorteio.prizeImageKey
          ? await this.armazenamento.urlParaLer(sorteio.prizeImageKey).catch(() => null)
          : null,
        regrasMd: sorteio.rulesMd,
        status: sorteio.status as StatusSorteio,
        abreEm: sorteio.opensAt?.toISOString() ?? null,
        sorteioEm: sorteio.drawAt.toISOString(),
        faltamSegundos: Math.max(
          0,
          Math.floor((sorteio.drawAt.getTime() - Date.now()) / 1000),
        ),
        participantes,
        meusBilhetes,
        comoContinuar: 'Mantenha as faturas em dia e o app instalado até a data do sorteio.',
        motivoSemBilhete:
          meusBilhetes.length === 0 ? await this.motivoSemBilhete(tx, ator.customerId) : null,
        valendo: this.valendo(sorteio),
        commitHash: sorteio.seedCommitHash
          ? Buffer.from(sorteio.seedCommitHash).toString('hex')
          : null,
        commitPublicadoEm: sorteio.commitPublishedAt?.toISOString() ?? null,
        urlDeVerificacao: sorteio.seedCommitHash ? this.urlDeVerificacao(sorteio.id) : null,
        anteriores: await this.anteriores(sorteio.id),
      } satisfies SorteioDetalhado;
    });
  }

  // ------------------------------------------------ verificação pública

  /**
   * A página `/sorteio/:id/verificar`, sem autenticação.
   *
   * Roda em contexto de sistema porque **não existe ator**: quem mais desconfia da
   * campanha é justamente quem ainda não é cliente. Exigir login para conferir um
   * sorteio é pedir para confiar na empresa antes de poder verificá-la.
   *
   * Nada de identificável sai daqui: o CSV tem UUID de contrato, e o ganhador aparece
   * com nome parcial. O prêmio não pode transformar alguém em alvo.
   */
  async verificar(sorteioId: string): Promise<VerificacaoDeSorteio> {
    return this.uow.executar(ATOR_SISTEMA, async (tx) => {
      const sorteio = await tx.raffle.findFirst({ where: { id: sorteioId } });
      if (!sorteio) throw new NotFoundException({ mensagem: 'Sorteio não encontrado.' });

      const snapshot = await tx.raffleSnapshot.findFirst({ where: { raffleId: sorteioId } });
      const resultado = await tx.raffleResult.findFirst({
        where: { raffleId: sorteioId, position: 1 },
      });

      let prova: ProvaDoSorteio | null = null;
      let ganhador: VerificacaoDeSorteio['ganhador'] = null;

      if (resultado && snapshot && sorteio.seedCommitHash && sorteio.entropyValue) {
        // O seed só aparece depois da revelação. Antes dela a página mostra o
        // commit, o snapshot, a entropia e o vencedor — e diz que falta revelar.
        const revelado = sorteio.seedRevealedAt !== null;
        if (revelado) {
          prova = {
            algoritmo: ALGORITMO,
            commitHash: Buffer.from(sorteio.seedCommitHash).toString('hex'),
            commitPublicadoEm: (sorteio.commitPublishedAt ?? sorteio.createdAt).toISOString(),
            seed: resultado.seedRevealed,
            seedReveladoEm: sorteio.seedRevealedAt!.toISOString(),
            snapshotSha256: Buffer.from(snapshot.snapshotSha256).toString('hex'),
            snapshotTiradoEm: snapshot.takenAt.toISOString(),
            entropia: sorteio.entropyValue,
            entropiaFonte: sorteio.externalEntropyRef ?? 'valor fixo de demonstração',
            entropiaPublicadaEm: (
              sorteio.entropyPublishedAt ?? resultado.createdAt
            ).toISOString(),
            mensagem: `${sorteio.entropyValue}|${Buffer.from(snapshot.snapshotSha256).toString('hex')}`,
            hmacHex: (resultado.proof as { hmacHex?: string }).hmacHex ?? '',
            n: snapshot.entriesCount,
            restoDecimal: (resultado.proof as { restoDecimal?: string }).restoDecimal ?? '',
            bilheteVencedor: Number(resultado.ticketNumber),
          };
        }

        const dono = await tx.contract.findFirst({
          where: { id: resultado.contractId },
          include: { customer: { select: { name: true } } },
        });
        ganhador = {
          bilhete: Number(resultado.ticketNumber),
          nome: nomeParcial(dono?.customer.name),
          cidade: null,
        };
      }

      return {
        sorteioId: sorteio.id,
        titulo: sorteio.title,
        premio: sorteio.prizeDescription,
        regrasMd: sorteio.rulesMd,
        status: sorteio.status as StatusSorteio,
        sorteadoEm: resultado?.createdAt.toISOString() ?? null,
        simulado: sorteio.simulated,
        numeroDaAutorizacao: sorteio.authorizationNumber,
        participantes: snapshot?.entriesCount ?? (await tx.raffleEntry.count({ where: { raffleId: sorteioId } })),
        prova,
        ganhador,
        urlDoSnapshot: snapshot ? `/raffles/${sorteio.id}/snapshot.csv` : null,
        // 12 linhas: o bastante para a pessoa ver o formato e reconhecer o próprio
        // bilhete. O arquivo inteiro está a um clique de distância.
        amostraDoSnapshot: (snapshot?.csv ?? '').split('\n').filter(Boolean).slice(0, 12),
      } satisfies VerificacaoDeSorteio;
    });
  }

  /** O CSV inteiro, para conferir o SHA-256 por fora com `sha256sum`. */
  async snapshotCsv(sorteioId: string): Promise<string> {
    return this.uow.executar(ATOR_SISTEMA, async (tx) => {
      const snapshot = await tx.raffleSnapshot.findFirst({ where: { raffleId: sorteioId } });
      if (!snapshot?.csv) {
        throw new NotFoundException({ mensagem: 'Este sorteio ainda não foi fechado.' });
      }
      return snapshot.csv;
    });
  }

  // --------------------------------------------------- operação (console)

  async paraOConsole(ator: Ator): Promise<SorteioNoConsole[]> {
    return this.uow.executar(ator, async (tx) => {
      const sorteios = await tx.raffle.findMany({
        where: { deletedAt: null },
        orderBy: { drawAt: 'desc' },
        take: 20,
      });
      const saida: SorteioNoConsole[] = [];

      for (const s of sorteios) {
        const snapshot = await tx.raffleSnapshot.findFirst({ where: { raffleId: s.id } });
        const resultado = await tx.raffleResult.findFirst({
          where: { raffleId: s.id, position: 1 },
        });
        const participantes = await tx.raffleEntry.count({ where: { raffleId: s.id } });

        const { proximoPasso, impedimento } = this.proximoPasso(s, snapshot, resultado);

        saida.push({
          id: s.id,
          titulo: s.title,
          premio: s.prizeDescription,
          status: s.status as StatusSorteio,
          simulado: s.simulated,
          valendo: this.valendo(s),
          numeroDaAutorizacao: s.authorizationNumber,
          sorteioEm: s.drawAt.toISOString(),
          commitHash: s.seedCommitHash ? Buffer.from(s.seedCommitHash).toString('hex') : null,
          commitPublicadoEm: s.commitPublishedAt?.toISOString() ?? null,
          snapshotSha256: snapshot ? Buffer.from(snapshot.snapshotSha256).toString('hex') : null,
          snapshotTiradoEm: snapshot?.takenAt.toISOString() ?? null,
          participantes: snapshot?.entriesCount ?? participantes,
          bilheteVencedor: resultado ? Number(resultado.ticketNumber) : null,
          seedRevelado: s.seedRevealedAt ? (resultado?.seedRevealed ?? null) : null,
          proximoPasso,
          impedimento,
        });
      }
      return saida;
    });
  }

  /**
   * Passo 1 — commit.
   *
   * Gera o seed, publica `sha256(seed)` e guarda o seed **cifrado**. A partir daqui o
   * seed não muda; a segunda chamada é recusada, e é isso que dá valor à primeira.
   */
  async comprometer(ator: Ator, sorteioId: string): Promise<SorteioNoConsole> {
    await this.uow.executar(ator, async (tx, auditar) => {
      const sorteio = await this.exigirSorteio(tx, sorteioId);
      if (sorteio.seedCommitHash) {
        throw new ConflictException({
          mensagem: 'Este sorteio já tem commit publicado. O seed não muda mais.',
        });
      }

      const seed = gerarSeed();
      const commit = hashDoCommit(seed);

      await tx.raffle.update({
        where: { id: sorteioId },
        data: {
          seedEnc: paraBytes(encryptField(seed)),
          seedCommitHash: paraBytes(Buffer.from(commit, 'hex')),
          commitPublishedAt: new Date(),
          status: 'comprometido',
        },
      });

      // O seed NÃO entra no log de auditoria: ele é o segredo do mecanismo até a
      // revelação, e o audit_log é lido pelo supervisor. Só o commit entra.
      await auditar({
        action: 'raffle.commit',
        entity: 'raffle',
        entityId: sorteioId,
        after: { commit_hash: commit, algoritmo: ALGORITMO },
      });
    });

    return this.umNoConsole(ator, sorteioId);
  }

  /**
   * Passo 2 — fechamento.
   *
   * Congela a lista de elegíveis (§9.1: ativo + adimplente + app visto nos últimos 30
   * dias), numera os bilhetes em ordem determinística, publica o CSV e o SHA-256.
   *
   * A numeração é por `contract_id` ordenado, não por data de inserção: o snapshot
   * precisa sair igual se for refeito, e ordem de INSERT não é estável.
   */
  async fechar(ator: Ator, sorteioId: string): Promise<SorteioNoConsole> {
    await this.uow.executar(ator, async (tx, auditar) => {
      const sorteio = await this.exigirSorteio(tx, sorteioId);
      if (!sorteio.seedCommitHash) {
        throw new ConflictException({
          mensagem: 'Publique o commit antes de fechar: o seed precisa existir antes da lista.',
        });
      }
      const jaFechado = await tx.raffleSnapshot.findFirst({ where: { raffleId: sorteioId } });
      if (jaFechado) {
        throw new ConflictException({ mensagem: 'Este sorteio já foi fechado.' });
      }

      const limite = new Date(Date.now() - DIAS_DE_APP_ATIVO * 86400_000);
      const elegiveis = await tx.contract.findMany({
        where: {
          status: 'ativo',
          isDelinquent: false,
          deletedAt: null,
          customer: { appInstalls: { some: { revokedAt: null, lastSeenAt: { gte: limite } } } },
        },
        select: { id: true, customerId: true },
        orderBy: { id: 'asc' },
      });

      // Bilhete extra por indicação convertida (§9.4).
      const indicacoes = await tx.referral.findMany({
        where: { status: 'convertido', convertedContractId: { not: null }, deletedAt: null },
        select: { convertedContractId: true, referrerCustomerId: true },
      });
      const comIndicacao = new Set(indicacoes.map((i) => i.referrerCustomerId));

      // Nada é apagado aqui. O fechamento acontece uma vez — a checagem de
      // `jaFechado` acima garante isso — e `updown_app` **não tem** DELETE em tabela
      // nenhuma (migration 010). Limpar antes de inserir seria pedir a permissão que
      // transforma "congelar a lista" em "refazer a lista".
      const bilhetes: { numero: number; contratoId: string; origem: string }[] = [];
      let numero = 0;
      for (const contrato of elegiveis) {
        numero += 1;
        bilhetes.push({ numero, contratoId: contrato.id, origem: 'contrato' });
        if (comIndicacao.has(contrato.customerId)) {
          numero += 1;
          bilhetes.push({ numero, contratoId: contrato.id, origem: 'indicacao' });
        }
      }

      if (bilhetes.length === 0) {
        throw new ConflictException({
          mensagem: 'Nenhum contrato elegível: não há o que sortear.',
        });
      }

      const instalacoes = await tx.appInstall.findMany({
        where: { customerId: { in: elegiveis.map((e) => e.customerId) }, revokedAt: null },
        select: { id: true, customerId: true },
        orderBy: { lastSeenAt: 'desc' },
      });
      const porCliente = new Map<string, string>();
      for (const i of instalacoes) if (!porCliente.has(i.customerId)) porCliente.set(i.customerId, i.id);
      const clientePorContrato = new Map(elegiveis.map((e) => [e.id, e.customerId]));

      await tx.raffleEntry.createMany({
        data: bilhetes.map((b) => ({
          raffleId: sorteioId,
          contractId: b.contratoId,
          appInstallId: porCliente.get(clientePorContrato.get(b.contratoId)!) ?? null,
          ticketNumber: BigInt(b.numero),
          origin: b.origem,
        })),
      });

      const csv = montarCsv(bilhetes);
      const sha = sha256Hex(csv);
      const chave = `sorteios/${sorteioId}/elegiveis.csv`;

      await tx.raffleSnapshot.create({
        data: {
          raffleId: sorteioId,
          entriesCount: bilhetes.length,
          snapshotSha256: paraBytes(Buffer.from(sha, 'hex')),
          fileKey: chave,
          csv,
        },
      });

      await tx.raffle.update({ where: { id: sorteioId }, data: { status: 'aberto' } });

      await auditar({
        action: 'raffle.snapshot',
        entity: 'raffle',
        entityId: sorteioId,
        after: { participantes: bilhetes.length, snapshot_sha256: sha, arquivo: chave },
      });

      // O MinIO é conveniência para quem quer baixar; a verdade fica na coluna `csv`,
      // que não depende de o bucket estar de pé na hora da conferência.
      await this.armazenamento
        .enviar(chave, Buffer.from(csv, 'utf8'), 'text/csv')
        .catch((erro: unknown) => {
          this.logger.warn(
            { sorteio: sorteioId, erro: erro instanceof Error ? erro.message : String(erro) },
            'CSV do snapshot nao subiu para o MinIO; a coluna csv segue sendo a fonte',
          );
        });
    });

    return this.umNoConsole(ator, sorteioId);
  }

  /**
   * Passo 3 — apuração.
   *
   * `HMAC(seed, entropia|snapshot) mod N`. A entropia é digitada no momento: em
   * produção, o resultado da Loteria Federal da data; na demonstração, um valor fixo
   * — e a página de verificação diz qual dos dois foi, com todas as letras.
   */
  async apurar(ator: Ator, sorteioId: string, entropia: string): Promise<SorteioNoConsole> {
    await this.uow.executar(ator, async (tx, auditar) => {
      const sorteio = await this.exigirSorteio(tx, sorteioId);

      // A trava legal (§9.3) fica aqui, no caminho da escrita, e não só na tela:
      // botão escondido volta com um `curl`.
      if (this.valendo(sorteio) && !sorteio.authorizationNumber) {
        throw new ConflictException({
          mensagem:
            'Sorteio valendo exige o número da autorização da Secretaria de Prêmios e ' +
            'Apostas cadastrado no regulamento (§9.3).',
        });
      }

      const snapshot = await tx.raffleSnapshot.findFirst({ where: { raffleId: sorteioId } });
      if (!snapshot) {
        throw new ConflictException({
          mensagem: 'Feche o sorteio antes de apurar: sem lista congelada não há N.',
        });
      }
      const jaApurado = await tx.raffleResult.findFirst({ where: { raffleId: sorteioId } });
      if (jaApurado) {
        throw new ConflictException({
          mensagem: 'Este sorteio já foi apurado. Apuração não se refaz.',
        });
      }

      const seed = decryptOptional(sorteio.seedEnc as Buffer | null);
      if (!seed) {
        throw new ConflictException({ mensagem: 'Este sorteio não tem seed comprometido.' });
      }

      const snapshotSha = Buffer.from(snapshot.snapshotSha256).toString('hex');
      const resultado = sortear({
        seed,
        entropia,
        snapshotSha256: snapshotSha,
        n: snapshot.entriesCount,
      });

      const vencedor = await tx.raffleEntry.findFirst({
        where: { raffleId: sorteioId, ticketNumber: BigInt(resultado.bilheteVencedor) },
      });
      if (!vencedor) {
        throw new ConflictException({
          mensagem: `O bilhete ${resultado.bilheteVencedor} não existe na lista fechada.`,
        });
      }

      await tx.raffleResult.create({
        data: {
          raffleId: sorteioId,
          position: 1,
          ticketNumber: BigInt(resultado.bilheteVencedor),
          contractId: vencedor.contractId,
          // Gravado aqui, mostrado só depois de `revelar`. O que faz o seed ser
          // secreto é a data de revelação, não escondê-lo do próprio banco.
          seedRevealed: seed,
          proof: {
            algoritmo: ALGORITMO,
            commit_hash: Buffer.from(sorteio.seedCommitHash!).toString('hex'),
            snapshot_sha256: snapshotSha,
            entropia,
            mensagem: resultado.mensagem,
            hmacHex: resultado.hmacHex,
            n: snapshot.entriesCount,
            restoDecimal: resultado.restoDecimal,
            bilhete_vencedor: resultado.bilheteVencedor,
            simulado: sorteio.simulated,
          },
        },
      });

      await tx.raffle.update({
        where: { id: sorteioId },
        data: {
          status: 'sorteado',
          entropyValue: entropia,
          entropyPublishedAt: new Date(),
          externalEntropyRef: sorteio.simulated
            ? 'valor fixo de demonstração'
            : 'Loteria Federal da data do sorteio',
        },
      });

      await auditar({
        action: 'raffle.draw',
        entity: 'raffle',
        entityId: sorteioId,
        after: {
          bilhete_vencedor: resultado.bilheteVencedor,
          contrato: vencedor.contractId,
          entropia,
          hmac: resultado.hmacHex,
          n: snapshot.entriesCount,
          simulado: sorteio.simulated,
        },
      });
    });

    return this.umNoConsole(ator, sorteioId);
  }

  /** Passo 4 — revelação do seed. A partir daqui a página pública fecha a conta. */
  async revelar(ator: Ator, sorteioId: string): Promise<SorteioNoConsole> {
    await this.uow.executar(ator, async (tx, auditar) => {
      const sorteio = await this.exigirSorteio(tx, sorteioId);
      if (sorteio.seedRevealedAt) {
        throw new ConflictException({ mensagem: 'O seed deste sorteio já foi revelado.' });
      }
      const resultado = await tx.raffleResult.findFirst({
        where: { raffleId: sorteioId, position: 1 },
      });
      if (!resultado) {
        throw new ConflictException({ mensagem: 'Apure o sorteio antes de revelar o seed.' });
      }

      const snapshot = await tx.raffleSnapshot.findFirstOrThrow({ where: { raffleId: sorteioId } });

      // A própria API confere antes de publicar. Se isto falhar, alguém editou o
      // banco na mão — e é melhor descobrir aqui do que na página pública.
      const conferencia = conferirSorteio({
        seed: resultado.seedRevealed,
        commitHash: Buffer.from(sorteio.seedCommitHash!).toString('hex'),
        entropia: sorteio.entropyValue!,
        snapshotSha256: Buffer.from(snapshot.snapshotSha256).toString('hex'),
        n: snapshot.entriesCount,
        bilheteVencedor: Number(resultado.ticketNumber),
      });
      if (!conferencia.confere) {
        throw new ConflictException({
          mensagem: `A prova não fecha: ${conferencia.problemas.join(' ')}`,
        });
      }

      await tx.raffle.update({
        where: { id: sorteioId },
        data: { seedRevealedAt: new Date() },
      });
      await tx.raffleResult.update({
        where: { id: resultado.id },
        data: { verifiedAt: new Date() },
      });

      await auditar({
        action: 'raffle.reveal',
        entity: 'raffle',
        entityId: sorteioId,
        after: {
          commit_hash: Buffer.from(sorteio.seedCommitHash!).toString('hex'),
          bilhete_vencedor: Number(resultado.ticketNumber),
          conferencia: 'ok',
        },
      });
    });

    return this.umNoConsole(ator, sorteioId);
  }

  // --------------------------------------------------------------- apoio

  private async umNoConsole(ator: Ator, sorteioId: string): Promise<SorteioNoConsole> {
    const todos = await this.paraOConsole(ator);
    const achado = todos.find((s) => s.id === sorteioId);
    if (!achado) throw new NotFoundException({ mensagem: 'Sorteio não encontrado.' });
    return achado;
  }

  private async exigirSorteio(tx: Tx, sorteioId: string) {
    const sorteio = await tx.raffle.findFirst({ where: { id: sorteioId, deletedAt: null } });
    if (!sorteio) throw new NotFoundException({ mensagem: 'Sorteio não encontrado.' });
    if (sorteio.status === 'cancelado') {
      throw new ConflictException({ mensagem: 'Este sorteio foi cancelado.' });
    }
    return sorteio;
  }

  private sorteioVigente(tx: Tx) {
    return tx.raffle.findFirst({
      where: {
        status: { in: ['aberto', 'comprometido'] },
        drawAt: { gt: new Date() },
        deletedAt: null,
      },
      orderBy: { drawAt: 'asc' },
    });
  }

  /**
   * Vale de verdade?
   *
   * Duas condições, e as duas são obrigatórias: a bandeira `RAFFLE_LIVE` e o número
   * da autorização cadastrado. A bandeira sozinha ligaria um sorteio ilegal com uma
   * variável de ambiente.
   */
  private valendo(sorteio: { simulated: boolean; authorizationNumber: string | null }): boolean {
    return config().RAFFLE_LIVE && !sorteio.simulated && Boolean(sorteio.authorizationNumber);
  }

  private proximoPasso(
    sorteio: { seedCommitHash: Uint8Array | null; seedRevealedAt: Date | null },
    snapshot: unknown | null,
    resultado: unknown | null,
  ): { proximoPasso: SorteioNoConsole['proximoPasso']; impedimento: string | null } {
    if (!sorteio.seedCommitHash) {
      return { proximoPasso: 'comprometer', impedimento: null };
    }
    if (!snapshot) {
      return { proximoPasso: 'fechar', impedimento: null };
    }
    if (!resultado) {
      return { proximoPasso: 'apurar', impedimento: null };
    }
    if (!sorteio.seedRevealedAt) {
      return { proximoPasso: 'revelar', impedimento: null };
    }
    return { proximoPasso: 'concluido', impedimento: null };
  }

  /**
   * Por que o cliente não tem bilhete.
   *
   * A resposta honesta evita o chamado "por que eu não estou concorrendo?" — que é o
   * que acontece quando a tela só mostra zero e cala.
   */
  private async motivoSemBilhete(tx: Tx, clienteId: string | null): Promise<string> {
    if (!clienteId) return 'Entre na sua conta para ver seus bilhetes.';

    const contrato = await tx.contract.findFirst({
      where: { customerId: clienteId, deletedAt: null },
      select: { isDelinquent: true, status: true },
    });
    if (!contrato) return 'Não encontramos um contrato ativo nesta conta.';
    if (contrato.status !== 'ativo') return 'Para concorrer, o contrato precisa estar ativo.';
    if (contrato.isDelinquent) return 'Para concorrer, a fatura precisa estar em dia.';
    return 'Seus bilhetes aparecem aqui assim que o sorteio for fechado.';
  }

  /**
   * Ganhadores dos sorteios anteriores (§9.4).
   *
   * O contrato do ganhador é de **outro cliente**, e a RLS — corretamente — não o
   * devolve para quem está olhando. Um `include: { contract: ... }` aqui não vazava
   * dado: ele quebrava, porque a relação é obrigatória no esquema e vinha nula.
   *
   * Então a leitura acontece em duas partes: o resultado e o sorteio vêm no contexto
   * do cliente (são catálogo público para quem está autenticado), e **só o nome** vem
   * de uma transação de sistema — já reduzido a nome parcial antes de sair daqui.
   * É a mesma travessia estreita do primeiro nome no painel do parceiro.
   */
  private async anteriores(exceto: string): Promise<GanhadorAnterior[]> {
    return this.uow.executar(ATOR_SISTEMA, async (tx) => {
      const resultados = await tx.raffleResult.findMany({
        where: {
          raffleId: { not: exceto },
          position: 1,
          // Só entra na lista o sorteio cuja semente já foi revelada. Anunciar um
          // ganhador antes disso é anunciar um resultado que ninguém consegue
          // conferir — e a lista existe justamente para levar à página que confere.
          raffle: { seedRevealedAt: { not: null }, deletedAt: null },
        },
        include: { raffle: true, contract: { include: { customer: { select: { name: true } } } } },
        orderBy: { createdAt: 'desc' },
        take: 6,
      });

      return resultados.map((r) => ({
        sorteioId: r.raffleId,
        titulo: r.raffle.title,
        premio: r.raffle.prizeDescription,
        sorteadoEm: r.createdAt.toISOString(),
        bilheteVencedor: Number(r.ticketNumber),
        ganhador: nomeParcial(r.contract.customer.name),
        urlDeVerificacao: this.urlDeVerificacao(r.raffleId),
      }));
    });
  }

  private urlDeVerificacao(sorteioId: string): string {
    return `${config().PUBLIC_WEB_URL}/sorteio/${sorteioId}/verificar`;
  }
}

/**
 * "Ana Paula Silva" -> "Ana P. S.".
 *
 * Ganhador de "1 ano de internet grátis" com nome inteiro publicado vira alvo de
 * golpe no dia seguinte — "oi, aqui é da UpDown, confirma seu CPF para receber o
 * prêmio". O nome parcial dá para o vizinho reconhecer e não dá para o golpista
 * procurar.
 */
export function nomeParcial(nome: string | undefined): string {
  if (!nome) return 'Assinante UpDown';
  const partes = nome.trim().split(/\s+/);
  const primeiro = partes[0] ?? '';
  const iniciais = partes.slice(1).map((p) => `${p.charAt(0).toUpperCase()}.`);
  return [primeiro, ...iniciais].join(' ');
}
