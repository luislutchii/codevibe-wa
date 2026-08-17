// Gerenciador de conexões multi-sessão do Baileys

import type {
  WASocket,
  WAMessage,
  WAMessageUpdate,
  ConnectionState,
} from '@whiskeysockets/baileys';
import { makeWASocket, DisconnectReason, fetchLatestBaileysVersion } from '@whiskeysockets/baileys';
import QRCode from 'qrcode';
import pino from 'pino';
import { config } from '../config';
import { useSupabaseAuthState } from '../adapters/supabase-auth-state';
import type { Session, QRCodeStatus, WebhookPayload, WebhookEvent } from '../types';

const logger = pino({ level: config.nodeEnv === 'production' ? 'info' : 'debug' });

interface ManagedSession extends Session {
  sock?: WASocket;
  qrCodeBase64?: string;
  reconnectAttempts: number;
  maxReconnectAttempts: 5;
}

export class ConnectionManager {
  private sessions: Map<string, ManagedSession> = new Map();
  private webhookUrl?: string;
  private webhookSecret?: string;

  constructor(webhookUrl?: string, webhookSecret?: string) {
    this.webhookUrl = webhookUrl;
    this.webhookSecret = webhookSecret;
  }

  async createSession(sessionData: {
    id: string;
    name: string;
    metadata?: Record<string, unknown>;
  }): Promise<Session> {
    if (this.sessions.has(sessionData.id)) {
      throw new Error(`Sessão ${sessionData.id} já existe`);
    }

    const session: ManagedSession = {
      id: sessionData.id,
      name: sessionData.name,
      status: 'disconnected',
      createdAt: new Date(),
      updatedAt: new Date(),
      reconnectAttempts: 0,
      maxReconnectAttempts: 5,
      metadata: sessionData.metadata,
    };

    this.sessions.set(sessionData.id, session);
    return this.toPublicSession(session);
  }

  async startSession(sessionId: string): Promise<Session> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Sessão ${sessionId} não encontrada`);
    }

    if (session.status === 'connected' || session.status === 'connecting') {
      return this.toPublicSession(session);
    }

    session.status = 'connecting';
    session.updatedAt = new Date();

    try {
      await this.connectBaileys(session);
    } catch (error) {
      session.status = 'error';
      session.updatedAt = new Date();
      logger.error({ sessionId, error }, 'Falha ao iniciar sessão');
      throw error;
    }

    return this.toPublicSession(session);
  }

  private async connectBaileys(session: ManagedSession): Promise<void> {
    const authState = await useSupabaseAuthState(session.id);

    const { version, isLatest } = await fetchLatestBaileysVersion();
    logger.info({ version, isLatest }, 'Versão do Baileys');

    const sock = makeWASocket({
      version,
      auth: authState.state,
      printQRInTerminal: config.baileys.printQRInTerminal,
      logger: logger.child({ sessionId: session.id }),
      defaultQueryTimeoutMs: config.baileys.defaultQueryTimeoutMs,
    });

    session.sock = sock;

    sock.ev.on('creds.update', authState.saveCreds);

    sock.ev.on('connection.update', async (update: Partial<ConnectionState>) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        session.qrCodeBase64 = await QRCode.toDataURL(qr);
        session.status = 'qr_ready';
        session.updatedAt = new Date();
        await this.emitWebhook('session.qr_updated', session.id, { qrcode: session.qrCodeBase64 });
        logger.info({ sessionId: session.id }, 'QR Code gerado');
      }

      if (connection === 'open') {
        session.qrCodeBase64 = undefined;
        session.status = 'connected';
        session.reconnectAttempts = 0;
        session.lastConnectedAt = new Date();
        session.updatedAt = new Date();

        // Obter info do usuário conectado
        if (sock.user) {
          session.phoneNumber = sock.user.id.split(':')[0];
          session.profileName = sock.user.name;
        }

        await this.emitWebhook('session.connected', session.id, {
          phoneNumber: session.phoneNumber,
          profileName: session.profileName,
        });
        logger.info({ sessionId: session.id, phone: session.phoneNumber }, 'Conectado com sucesso');
      }

      if (connection === 'close') {
        const baileysError = lastDisconnect?.error as Error & { output?: { statusCode?: number } };
        const statusCode = baileysError?.output?.statusCode;
        const shouldReconnect = statusCode !== DisconnectReason.loggedOut;

        session.status = 'disconnected';
        session.sock = undefined;
        session.updatedAt = new Date();

        await this.emitWebhook('session.disconnected', session.id, {
          reason: lastDisconnect?.error?.message,
          statusCode,
          shouldReconnect,
        });

        logger.warn({ sessionId: session.id, statusCode, shouldReconnect }, 'Desconectado');

        if (shouldReconnect && session.reconnectAttempts < session.maxReconnectAttempts) {
          session.reconnectAttempts++;
          session.status = 'connecting';
          logger.info(
            { sessionId: session.id, attempt: session.reconnectAttempts },
            'Tentando reconectar...'
          );

          setTimeout(() => this.connectBaileys(session), 5000 * session.reconnectAttempts);
        } else if (!shouldReconnect) {
          logger.info({ sessionId: session.id }, 'Logout detectado, sessão expirada');
          await this.emitWebhook('session.error', session.id, {
            code: 'SESSION_EXPIRED',
            message: 'Sessão expirada, novo QR Code necessário',
          });
        }
      }
    });

    // Eventos de mensagens
    sock.ev.on('messages.upsert', async ({ messages }: { messages: WAMessage[]; type: string }) => {
      for (const msg of messages) {
        if (msg.key.fromMe) continue; // Ignorar mensagens próprias

        await this.emitWebhook('message.received', session.id, {
          messageId: msg.key.id,
          from: msg.key.remoteJid,
          body: msg.message?.conversation || msg.message?.extendedTextMessage?.text || '',
          timestamp: msg.messageTimestamp,
          type: Object.keys(msg.message || {})[0],
        });
      }
    });

    sock.ev.on('messages.update', async (updates: WAMessageUpdate[]) => {
      for (const { key, update } of updates) {
        if (update.status) {
          await this.emitWebhook('message.delivered', session.id, {
            messageId: key.id,
            status: update.status,
            timestamp: Date.now(),
          });
        }
      }
    });
  }

  async getQRCode(
    sessionId: string
  ): Promise<{ status: QRCodeStatus; qrcode?: string; session: Session }> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Sessão ${sessionId} não encontrada`);
    }

    if (session.status === 'connected') {
      return { status: 'connected', session: this.toPublicSession(session) };
    }

    if (session.status === 'qr_ready' && session.qrCodeBase64) {
      return {
        status: 'scan_qr',
        qrcode: session.qrCodeBase64,
        session: this.toPublicSession(session),
      };
    }

    if (session.status === 'connecting') {
      return { status: 'generating', session: this.toPublicSession(session) };
    }

    return { status: session.status as QRCodeStatus, session: this.toPublicSession(session) };
  }

  async getSessionStatus(sessionId: string): Promise<Session> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Sessão ${sessionId} não encontrada`);
    }
    return this.toPublicSession(session);
  }

  async listSessions(): Promise<Session[]> {
    return Array.from(this.sessions.values()).map((s) => this.toPublicSession(s));
  }

  async sendMessage(
    sessionId: string,
    number: string,
    message: string,
    options?: { quotedMessageId?: string }
  ): Promise<{ messageId: string; status: string }> {
    const session = this.sessions.get(sessionId);
    if (!session || !session.sock || session.status !== 'connected') {
      throw new Error('WhatsApp não está conectado');
    }

    const jid = number.includes('@') ? number : `${number}@s.whatsapp.net`;

    const sent = await session.sock.sendMessage(
      jid,
      { text: message },
      {
        quoted: options?.quotedMessageId ? { key: { id: options.quotedMessageId } } : undefined,
      }
    );

    return {
      messageId: sent?.key?.id || '',
      status: 'sent',
    };
  }

  async deleteSession(sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Sessão ${sessionId} não encontrada`);
    }

    if (session.sock) {
      await session.sock.logout();
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const _sock = session.sock;
      session.sock = undefined;
    }

    // Deletar do Supabase
    const { SupabaseAuthStateAdapter } = await import('../adapters/supabase-auth-state.js');
    await new SupabaseAuthStateAdapter(sessionId).delete();

    this.sessions.delete(sessionId);
    logger.info({ sessionId }, 'Sessão deletada');
  }

  private toPublicSession(session: ManagedSession): Session {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { sock, qrCodeBase64, reconnectAttempts, maxReconnectAttempts, ...publicSession } =
      session;
    return publicSession;
  }

  private async emitWebhook(event: WebhookEvent, sessionId: string, data: unknown): Promise<void> {
    if (!this.webhookUrl) return;

    const payload: WebhookPayload = {
      event,
      sessionId,
      timestamp: Date.now(),
      data,
    };

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };

      if (this.webhookSecret) {
        const crypto = await import('crypto');
        const signature = crypto
          .createHmac('sha256', this.webhookSecret)
          .update(JSON.stringify(payload))
          .digest('hex');
        headers['X-CodeVibe-Signature'] = `sha256=${signature}`;
      }

      await fetch(this.webhookUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
    } catch (error) {
      logger.error({ event, sessionId, error }, 'Falha ao enviar webhook');
    }
  }

  getSessionCount(): number {
    return this.sessions.size;
  }

  getConnectedCount(): number {
    return Array.from(this.sessions.values()).filter((s) => s.status === 'connected').length;
  }
}
