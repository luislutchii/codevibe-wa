import dotenv from 'dotenv';
dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || '3000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',

  supabase: {
    url: process.env.SUPABASE_URL || '',
    anonKey: process.env.SUPABASE_ANON_KEY || '',
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
    bucket: process.env.SUPABASE_BUCKET || 'codevibe-sessions',
  },

  api: {
    prefix: '/api/v1',
    corsOrigin: process.env.CORS_ORIGIN || '*',
  },

  baileys: {
    version: 'latest',
    printQRInTerminal: false,
    defaultQueryTimeoutMs: 60000,
  },

  worker: {
    enabled: process.env.WORKER_ENABLED === 'true',
    pollIntervalMs: 5000,
  },
} as const;

export type Config = typeof config;
