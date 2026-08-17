// Rotas da API REST - CodeVibe WA

import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import type { ConnectionManager } from '../services/connection-manager';
import { config } from '../config';
import type { CreateSessionDto, SendMessageDto, QRCodeResponse } from '../types';

// Schemas de validação
const createSessionSchema = z.object({
  body: z.object({
    name: z.string().min(1).max(100),
    metadata: z.record(z.string(), z.unknown()).optional(),
  }),
});

const sendMessageSchema = z.object({
  body: z.object({
    sessionId: z.string().uuid(),
    number: z.string().regex(/^\d{10,15}$/),
    message: z.string().min(1).max(4096),
    options: z
      .object({
        quotedMessageId: z.string().optional(),
        mentions: z.array(z.string()).optional(),
        linkPreview: z.boolean().optional(),
      })
      .optional(),
  }),
});

const sessionIdParamSchema = z.object({
  params: z.object({
    sessionId: z.string().uuid(),
  }),
});

export async function registerRoutes(app: FastifyInstance, connectionManager: ConnectionManager) {
  // Health check
  app.get('/health', async () => ({
    status: 'ok',
    timestamp: new Date().toISOString(),
    sessions: {
      total: connectionManager.getSessionCount(),
      connected: connectionManager.getConnectedCount(),
    },
  }));

  // POST /api/v1/sessions - Criar nova sessão
  app.post<{ Body: CreateSessionDto }>(
    `${config.api.prefix}/sessions`,
    { schema: createSessionSchema },
    async (request: FastifyRequest<{ Body: CreateSessionDto }>, reply: FastifyReply) => {
      const { name, metadata } = request.body;
      const sessionId = crypto.randomUUID();

      const session = await connectionManager.createSession({ id: sessionId, name, metadata });

      // Iniciar conexão automaticamente
      await connectionManager.startSession(sessionId);

      return reply.status(201).send({
        success: true,
        data: session,
      });
    }
  );

  // GET /api/v1/sessions - Listar todas as sessões
  app.get(`${config.api.prefix}/sessions`, async () => {
    const sessions = await connectionManager.listSessions();
    return {
      success: true,
      data: sessions,
    };
  });

  // GET /api/v1/sessions/:sessionId - Status da sessão
  app.get<{ Params: { sessionId: string } }>(
    `${config.api.prefix}/sessions/:sessionId`,
    { schema: sessionIdParamSchema },
    async (request, reply) => {
      const { sessionId } = request.params;
      try {
        const session = await connectionManager.getSessionStatus(sessionId);
        return {
          success: true,
          data: session,
        };
      } catch {
        return reply.status(404).send({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Sessão não encontrada' },
        });
      }
    }
  );

  // GET /api/v1/auth/qrcode - Obter QR Code
  app.get<{ Params: { sessionId: string } }>(
    `${config.api.prefix}/auth/qrcode`,
    { schema: sessionIdParamSchema },
    async (request, reply) => {
      const { sessionId } = request.params;
      try {
        const result = await connectionManager.getQRCode(sessionId);

        const response: QRCodeResponse = {
          status: result.status,
          qrcode: result.qrcode,
          session: result.session,
          message:
            result.status === 'generating'
              ? 'Gerando QR Code, tente novamente em alguns segundos.'
              : result.status === 'scan_qr'
                ? 'Escaneie o QR Code com seu WhatsApp'
                : result.status === 'connected'
                  ? 'WhatsApp já está conectado!'
                  : undefined,
        };

        const statusCode =
          result.status === 'error' ? 500 : result.status === 'generating' ? 503 : 200;

        return reply.status(statusCode).send({
          success: result.status !== 'error',
          data: response,
          error:
            result.status === 'error'
              ? { code: 'QR_ERROR', message: 'Erro ao gerar QR Code' }
              : undefined,
        });
      } catch {
        return reply.status(404).send({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Sessão não encontrada' },
        });
      }
    }
  );

  // GET /api/v1/auth/status - Status de conexão (alias)
  app.get<{ Params: { sessionId: string } }>(
    `${config.api.prefix}/auth/status`,
    { schema: sessionIdParamSchema },
    async (request, reply) => {
      const { sessionId } = request.params;
      try {
        const session = await connectionManager.getSessionStatus(sessionId);
        return {
          success: true,
          data: { session },
        };
      } catch {
        return reply.status(404).send({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Sessão não encontrada' },
        });
      }
    }
  );

  // POST /api/v1/messages/send - Enviar mensagem
  app.post<{ Body: SendMessageDto }>(
    `${config.api.prefix}/messages/send`,
    { schema: sendMessageSchema },
    async (request, reply) => {
      const { sessionId, number, message, options } = request.body;

      try {
        const result = await connectionManager.sendMessage(sessionId, number, message, options);
        return {
          success: true,
          data: {
            messageId: result.messageId,
            status: result.status,
            timestamp: Date.now(),
          },
        };
      } catch (error) {
        const statusCode =
          error instanceof Error && error.message.includes('não está conectado') ? 400 : 500;
        return reply.status(statusCode).send({
          success: false,
          error: {
            code: 'SEND_FAILED',
            message: error instanceof Error ? error.message : 'Erro ao enviar mensagem',
          },
        });
      }
    }
  );

  // DELETE /api/v1/sessions/:sessionId - Deletar sessão (logout)
  app.delete<{ Params: { sessionId: string } }>(
    `${config.api.prefix}/sessions/:sessionId`,
    { schema: sessionIdParamSchema },
    async (request, reply) => {
      const { sessionId } = request.params;
      try {
        await connectionManager.deleteSession(sessionId);
        return {
          success: true,
          data: { message: 'Sessão removida com sucesso' },
        };
      } catch {
        return reply.status(404).send({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Sessão não encontrada' },
        });
      }
    }
  );

  // POST /api/v1/sessions/:sessionId/restart - Reiniciar sessão
  app.post<{ Params: { sessionId: string } }>(
    `${config.api.prefix}/sessions/:sessionId/restart`,
    { schema: sessionIdParamSchema },
    async (request, reply) => {
      const { sessionId } = request.params;
      try {
        await connectionManager.deleteSession(sessionId);
        // Recriar com mesmo ID (precisa do nome original)
        const sessions = await connectionManager.listSessions();
        const oldSession = sessions.find((s) => s.id === sessionId);

        if (!oldSession) {
          return reply.status(404).send({
            success: false,
            error: { code: 'NOT_FOUND', message: 'Sessão não encontrada' },
          });
        }

        // Note: Em produção, salvar o nome em um store separado
        const newSession = await connectionManager.createSession({
          id: sessionId,
          name: oldSession.name,
          metadata: oldSession.metadata,
        });
        await connectionManager.startSession(sessionId);

        return {
          success: true,
          data: newSession,
        };
      } catch {
        return reply.status(500).send({
          success: false,
          error: { code: 'RESTART_FAILED', message: 'Falha ao reiniciar sessão' },
        });
      }
    }
  );
}
