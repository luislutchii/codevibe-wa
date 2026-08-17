# CodeVibe WA - Docker Configuration
# Para o Worker contínuo (Render, Railway, Fly.io, Koolify, etc.)

# ===========================================
# Dockerfile para Worker
# ===========================================
FROM node:22-alpine AS base

# Instalar dependências do sistema para Baileys (sharp, etc.)
RUN apk add --no-cache \
    python3 \
    make \
    g++ \
    vips-dev \
    git

WORKDIR /app

# Copiar package files
COPY package*.json ./

# Instalar dependências de produção
RUN npm ci --only=production --ignore-scripts

# Copiar código compilado
COPY dist ./dist

# Variáveis de ambiente
ENV NODE_ENV=production
ENV WORKER_ENABLED=true

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=10s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3000/health', (r) => { if (r.statusCode !== 200) process.exit(1) })"

# Executar worker
CMD ["node", "dist/workers/continuous-worker.js"]

# ===========================================
# Dockerfile para API (opcional, Vercel usa build próprio)
# ===========================================
# FROM node:22-alpine AS api
# WORKDIR /app
# COPY package*.json ./
# RUN npm ci --only=production --ignore-scripts
# COPY dist ./dist
# ENV NODE_ENV=production
# EXPOSE 3000
# CMD ["node", "dist/index.js"]

# ===========================================
# docker-compose.yml para desenvolvimento local
# ===========================================
# version: '3.8'
# 
# services:
#   api:
#     build:
#       context: .
#       dockerfile: Dockerfile
#       target: api
#     ports:
#       - "3000:3000"
#     environment:
#       - NODE_ENV=development
#       - SUPABASE_URL=${SUPABASE_URL}
#       - SUPABASE_ANON_KEY=${SUPABASE_ANON_KEY}
#       - SUPABASE_SERVICE_ROLE_KEY=${SUPABASE_SERVICE_ROLE_KEY}
#       - SUPABASE_BUCKET=codevibe-sessions
#       - WEBHOOK_URL=${WEBHOOK_URL}
#       - WEBHOOK_SECRET=${WEBHOOK_SECRET}
#     volumes:
#       - ./src:/app/src
#       - ./package.json:/app/package.json
#     command: npm run dev
# 
#   worker:
#     build:
#       context: .
#       dockerfile: Dockerfile
#       target: base
#     environment:
#       - NODE_ENV=development
#       - SUPABASE_URL=${SUPABASE_URL}
#       - SUPABASE_ANON_KEY=${SUPABASE_ANON_KEY}
#       - SUPABASE_SERVICE_ROLE_KEY=${SUPABASE_SERVICE_ROLE_KEY}
#       - SUPABASE_BUCKET=codevibe-sessions
#       - WEBHOOK_URL=${WEBHOOK_URL}
#       - WEBHOOK_SECRET=${WEBHOOK_SECRET}
#       - WORKER_ENABLED=true
#     volumes:
#       - ./src:/app/src
#       - ./package.json:/app/package.json
#     command: npm run dev:worker
#     depends_on:
#       - api