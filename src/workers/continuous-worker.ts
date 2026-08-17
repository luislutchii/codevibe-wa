// Worker contínuo para manter conexões Baileys ativas 24/7
// Roda em Render, Railway, Fly.io, Koolify, ou qualquer container que não durma

import pino from 'pino';
import { config } from '../config';
import { ConnectionManager } from '../services/connection-manager';
import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient, PostgrestSingleResponse } from '@supabase/supabase-js';

const logger = pino({ level: config.nodeEnv === 'production' ? 'info' : 'debug' });

const supabase: SupabaseClient = createClient(
  config.supabase.url,
  config.supabase.serviceRoleKey
) as SupabaseClient;

interface PersistedSession {
  id: string;
  name: string;
  status: string;
  metadata?: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

function toPersistedSession(data: unknown): PersistedSession[] {
  return (data as PersistedSession[]) || [];
}

export class CodeVibeWorker {
  private connectionManager: ConnectionManager;
  private pollInterval: NodeJS.Timeout | null = null;
  private isRunning = false;

  constructor() {
    this.connectionManager = new ConnectionManager(
      process.env.WEBHOOK_URL,
      process.env.WEBHOOK_SECRET
    );
  }

  async start(): Promise<void> {
    if (this.isRunning) {
      logger.warn('Worker já está rodando');
      return;
    }

    this.isRunning = true;
    logger.info('🔄 Iniciando CodeVibe Worker...');

    // 1. Carregar sessões persistidas do Supabase Database
    await this.restoreSessionsFromDatabase();

    // 2. Iniciar polling para sessões novas/atualizadas
    this.startPolling();

    logger.info('✅ CodeVibe Worker rodando');
  }

  async stop(): Promise<void> {
    this.isRunning = false;

    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }

    // Desconectar todas as sessões graciosamente
    const sessions = await this.connectionManager.listSessions();
    for (const session of sessions) {
      if (session.status === 'connected') {
        try {
          await this.connectionManager.deleteSession(session.id);
        } catch (error) {
          logger.error({ sessionId: session.id, error }, 'Erro ao desconectar sessão no shutdown');
        }
      }
    }

    logger.info('🛑 CodeVibe Worker parado');
  }

  private async restoreSessionsFromDatabase(): Promise<void> {
    try {
      const { data, error } = (await supabase
        .from('sessions')
        .select('*')
        .in('status', [
          'connected',
          'connecting',
          'qr_ready',
        ])) as unknown as PostgrestSingleResponse<PersistedSession[]>;

      if (error) {
        logger.error({ error }, 'Falha ao buscar sessões do banco');
        return;
      }

      if (!data || data.length === 0) {
        logger.info('Nenhuma sessão ativa para restaurar');
        return;
      }

      logger.info({ count: data.length }, 'Restaurando sessões do banco...');

      for (const session of toPersistedSession(data)) {
        try {
          // Recriar no ConnectionManager
          await this.connectionManager.createSession({
            id: session.id,
            name: session.name,
            metadata: session.metadata,
          });

          // Iniciar conexão (Baileys recupera credenciais do Storage)
          await this.connectionManager.startSession(session.id);

          logger.info({ sessionId: session.id, name: session.name }, 'Sessão restaurada');
        } catch (error) {
          logger.error({ sessionId: session.id, error }, 'Falha ao restaurar sessão');
        }
      }
    } catch (error) {
      logger.error({ error }, 'Erro crítico na restauração de sessões');
    }
  }

  private startPolling(): void {
    this.pollInterval = setInterval(async () => {
      if (!this.isRunning) return;

      try {
        await this.syncSessions();
      } catch (error) {
        logger.error({ error }, 'Erro no polling de sessões');
      }
    }, config.worker.pollIntervalMs);

    // Não impedir o processo de sair
    this.pollInterval.unref?.();
  }

  private async syncSessions(): Promise<void> {
    // Buscar sessões que devem estar ativas no banco
    const { data: dbSessions, error } = (await supabase
      .from('sessions')
      .select('id, name, status, metadata')
      .in('status', ['connected', 'connecting', 'qr_ready'])) as unknown as PostgrestSingleResponse<
      PersistedSession[]
    >;

    if (error || !dbSessions) return;

    const managerSessions = await this.connectionManager.listSessions();
    const managerIds = new Set(managerSessions.map((s) => s.id));
    const dbIds = new Set(toPersistedSession(dbSessions).map((s) => s.id));

    // Sessões no banco mas não no manager -> iniciar
    for (const dbSession of toPersistedSession(dbSessions)) {
      if (!managerIds.has(dbSession.id)) {
        logger.info({ sessionId: dbSession.id }, 'Sessão encontrada no banco, iniciando...');
        try {
          await this.connectionManager.createSession({
            id: dbSession.id,
            name: dbSession.name,
            metadata: dbSession.metadata,
          });
          await this.connectionManager.startSession(dbSession.id);
        } catch (error) {
          logger.error({ sessionId: dbSession.id, error }, 'Falha ao sincronizar sessão');
        }
      }
    }

    // Sessões no manager mas não no banco (status ativo) -> verificar
    for (const mSession of managerSessions) {
      if (!dbIds.has(mSession.id) && mSession.status === 'connected') {
        logger.warn(
          { sessionId: mSession.id },
          'Sessão conectada mas não no banco, verificando...'
        );
        // Opcional: sincronizar status no banco
      }
    }
  }

  getConnectionManager(): ConnectionManager {
    return this.connectionManager;
  }
}

// Entry point para execução direta
async function main(): Promise<void> {
  const worker = new CodeVibeWorker();

  // Graceful shutdown
  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, 'Sinal de encerramento recebido');
    await worker.stop();
    process.exit(0);
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));

  await worker.start();

  // Manter processo vivo
  logger.info('Worker ativo. Pressione Ctrl+C para parar.');
}

main().catch((error: unknown) => {
  logger.error({ error }, 'Falha fatal no worker');
  process.exit(1);
});
