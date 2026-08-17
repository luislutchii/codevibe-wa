// Entry point principal - API Server (Vercel compatible)

import Fastify from 'fastify';
import cors from '@fastify/cors';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import pino from 'pino';
import { config } from './config';
import { ConnectionManager } from './services/connection-manager';
import { registerRoutes } from './routes/api';

const logger = pino({ level: config.nodeEnv === 'production' ? 'info' : 'debug' });

// Instância global do ConnectionManager
export const connectionManager = new ConnectionManager(
  process.env.WEBHOOK_URL,
  process.env.WEBHOOK_SECRET
);

async function buildApp() {
  const app = Fastify({
    logger: config.nodeEnv !== 'production',
    ajv: { customOptions: { coerceTypes: 'array' } },
  });

  // CORS
  await app.register(cors, {
    origin: config.api.corsOrigin,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  // Swagger/OpenAPI
  await app.register(swagger, {
    openapi: {
      info: {
        title: 'CodeVibe WA API',
        description:
          'API REST para automação WhatsApp via Baileys - Multi-sessão, Serverless-ready',
        version: '1.0.0',
        contact: { name: 'Lutchi Enterprise Systems', url: 'https://lutchi.vercel.app' },
      },
      servers: [{ url: `http://localhost:${config.port}`, description: 'Development' }],
      components: {
        securitySchemes: {
          bearerAuth: { type: 'http', scheme: 'bearer' },
        },
      },
      security: [{ bearerAuth: [] }],
    },
  });

  await app.register(swaggerUi, {
    routePrefix: '/docs',
    uiConfig: { docExpansion: 'list', deepLinking: true },
  });

  // Registrar rotas
  await registerRoutes(app, connectionManager);

  // Error handler global
  app.setErrorHandler((error, request, reply) => {
    logger.error({ error, url: request.url }, 'Unhandled error');
    return reply.status(500).send({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Erro interno do servidor' },
    });
  });

  // 404 handler
  app.setNotFoundHandler((request, reply) => {
    return reply.status(404).send({
      success: false,
      error: { code: 'NOT_FOUND', message: `Rota ${request.method} ${request.url} não encontrada` },
    });
  });

  return app;
}

async function start() {
  try {
    const app = await buildApp();

    await app.listen({ port: config.port, host: '0.0.0.0' });
    logger.info(`🚀 CodeVibe WA API rodando em http://localhost:${config.port}`);
    logger.info(`📚 Documentação: http://localhost:${config.port}/docs`);
    logger.info(`📊 Health: http://localhost:${config.port}/health`);
  } catch (err) {
    logger.error(err, 'Falha ao iniciar servidor');
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGTERM', async () => {
  logger.info('SIGTERM recebido, encerrando...');
  process.exit(0);
});

process.on('SIGINT', async () => {
  logger.info('SIGINT recebido, encerrando...');
  process.exit(0);
});

start();

export { buildApp };
