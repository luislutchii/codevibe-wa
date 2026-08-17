# CodeVibe WA

> **API REST para automação WhatsApp via Baileys** — Multi-sessão, Serverless-ready (Vercel + Supabase + Worker contínuo)

[![Node.js](https://img.shields.io/badge/Node.js-22+-green)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.5-blue)](https://typescriptlang.org)
[![Baileys](https://img.shields.io/badge/Baileys-7.0--rc14-orange)](https://github.com/WhiskeySockets/Baileys)
[![Fastify](https://img.shields.io/badge/Fastify-4.28-black)](https://fastify.io)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-3ECF8E)](https://supabase.com)
[![Vercel](https://img.shields.io/badge/Vercel-Deploy-000000)](https://vercel.com)
[![License](https://img.shields.io/badge/License-MIT-yellow)](LICENSE)

---

## 🎯 O Problema

O **Baileys** é a melhor biblioteca open-source para WhatsApp Web, mas **só roda em Node.js**. Sistemas em Python, PHP, Laravel, Go, C#, Java, etc. não conseguem usá-lo nativamente.

## ✅ A Solução: CodeVibe WA

Uma **camada de abstração REST/HTTP** que expõe o Baileys via API — qualquer linguagem consegue:
- 🔐 Gerar QR Code e conectar WhatsApp
- 📨 Enviar/receber mensagens
- 📱 Gerenciar múltiplas sessões simultâneas
- 🔄 Persistir sessões no Supabase (sobrevive a restarts)
- ☁️ Deploy serverless no Vercel + Worker contínuo barato

---

## 🏗️ Arquitetura

```
┌─────────────────────────────────────────────────────────────────────┐
│                        SEU SISTEMA (Python, PHP, Go, etc.)         │
│                                                                     │
│   GET  /api/v1/auth/qrcode?sessionId=...                           │
│   POST /api/v1/messages/send                                        │
│   GET  /api/v1/sessions                                             │
└─────────────────────────────┬───────────────────────────────────────┘
                              │ HTTPS/REST
                              ▼
┌─────────────────────────────────────────────────────────────────────┐
│                      VERCEL (API Gateway Serverless)               │
│                                                                     │
│   • Endpoints REST (/auth, /messages, /sessions)                   │
│   • Autenticação, validação, rate limiting                         │
│   • Consulta estado no Supabase                                    │
│   • Escala automática, custo ~$0                                   │
└─────────────────────────────┬───────────────────────────────────────┘
                              │
              ┌───────────────┴───────────────┐
              ▼                               ▼
┌─────────────────────────┐   ┌─────────────────────────────┐
│    SUPABASE DATABASE    │   │    SUPABASE STORAGE         │
│                         │   │                             │
│  • sessions (Postgres)  │   • codevibe-sessions bucket   │
│  • message_logs         │   • auth_state_<sessionId>.json│
│  • webhook_logs         │   • Persistência de credenciais│
└─────────────────────────┘   └─────────────────────────────┘
              │                               │
              └───────────────┬───────────────┘
                              ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    WORKER CONTÍNUO (Render/Railway/Fly.io)         │
│                                                                     │
│   • Baileys WebSocket 24/7 (não dorme)                             │
│   • Lê/escreve sessões no Supabase Storage                         │
│   • Sincroniza com DB via polling                                  │
│   • Emite webhooks para seu sistema                                │
│   • Custo: ~$5-7/mês (Render/Railway free tier)                    │
└─────────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────────┐
│                      WHATSAPP SERVERS (WebSocket)                  │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 🚀 Quick Start

### 1. Pré-requisitos
- Node.js 22+
- Conta no [Supabase](https://supabase.com) (gratuito)
- Conta no [Vercel](https://vercel.com) (gratuito)
- Conta no [Render](https://render.com) ou [Railway](https://railway.app) para o Worker (gratuito/barato)

### 2. Clone e instale
```bash
git clone https://github.com/lutchi/codevibe-wa
cd codevibe-wa
npm install
```

### 3. Configure Supabase
1. Crie projeto no Supabase
2. Execute `supabase/schema.sql` no SQL Editor
3. Crie bucket `codevibe-sessions` no Storage (privado)
4. Copie as credenciais: URL, Anon Key, Service Role Key

### 4. Configure variáveis
```bash
cp .env.example .env
# Edite .env com suas credenciais
```

### 5. Desenvolvimento local
```bash
# Terminal 1: API
npm run dev

# Terminal 2: Worker (opcional local)
npm run dev:worker
```

API: http://localhost:3000  
Docs: http://localhost:3000/docs  
Health: http://localhost:3000/health

---

## 📡 API Reference

### Base URL
```
Production: https://seu-projeto.vercel.app/api/v1
Local:      http://localhost:3000/api/v1
```

### Autenticação (opcional)
```http
Authorization: Bearer SUA_API_KEY
```

---

### Sessões

#### Criar sessão
```http
POST /sessions
Content-Type: application/json

{
  "name": "Meu Bot",
  "metadata": { "project": "vendas" }
}
```

#### Listar sessões
```http
GET /sessions
```

#### Status da sessão
```http
GET /sessions/{sessionId}
```

#### Deletar sessão (logout)
```http
DELETE /sessions/{sessionId}
```

#### Reiniciar sessão (novo QR)
```http
POST /sessions/{sessionId}/restart
```

---

### Autenticação WhatsApp

#### Obter QR Code
```http
GET /auth/qrcode?sessionId={sessionId}
```

**Respostas:**
```json
// QR pronto para escanear
{
  "success": true,
  "data": {
    "status": "qr_ready",
    "qrcode": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg...",
    "session": { "id": "...", "name": "Meu Bot", "status": "qr_ready" },
    "message": "Escaneie o QR Code com seu WhatsApp"
  }
}

// Já conectado
{
  "success": true,
  "data": {
    "status": "connected",
    "session": { "id": "...", "name": "Meu Bot", "status": "connected" },
    "message": "WhatsApp já está conectado!"
  }
}

// Gerando...
{
  "success": true,
  "data": {
    "status": "generating",
    "session": { "id": "...", "name": "Meu Bot", "status": "connecting" },
    "message": "Gerando QR Code, tente novamente em alguns segundos."
  }
}
```

#### Status de conexão (alias)
```http
GET /auth/status?sessionId={sessionId}
```

---

### Mensagens

#### Enviar mensagem
```http
POST /messages/send
Content-Type: application/json

{
  "sessionId": "uuid-da-sessao",
  "number": "5511999999999",
  "message": "Olá via CodeVibe WA!",
  "options": {
    "quotedMessageId": "opcional-id-para-responder"
  }
}
```

**Resposta:**
```json
{
  "success": true,
  "data": {
    "messageId": "3EB0...",
    "status": "sent",
    "timestamp": 1700000000000
  }
}
```

---

## 💻 Exemplos de Uso

### cURL
```bash
# Criar sessão
curl -X POST https://api.seudominio.com/api/v1/sessions \
  -H "Content-Type: application/json" \
  -d '{"name": "Bot Vendas"}'

# Obter QR Code
curl "https://api.seudominio.com/api/v1/auth/qrcode?sessionId=SESSION_ID"

# Enviar mensagem
curl -X POST https://api.seudominio.com/api/v1/messages/send \
  -H "Content-Type: application/json" \
  -d '{"sessionId": "SESSION_ID", "number": "5511999999999", "message": "Teste!"}'
```

### Python
```python
# pip install httpx python-dotenv
from examples.python_client import CodeVibeWAClient

client = CodeVibeWAClient("https://api.seudominio.com")
session = client.create_session("Meu Bot")
client.wait_for_connection(session.id)  # Salva QR Code como PNG
client.send_message(session.id, "5511999999999", "Olá Python!")
```

### PHP
```php
// composer require guzzlehttp/guzzle
require 'examples/php_client.php';

$client = new CodeVibeWAClient('https://api.seudominio.com');
$session = $client->createSession('Meu Bot');
$client->waitForConnection($session['id']);
$client->sendMessage($session['id'], '5511999999999', 'Olá PHP!');
```

### JavaScript/TypeScript
```typescript
// fetch nativo
const session = await fetch('https://api.seudominio.com/api/v1/sessions', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ name: 'Meu Bot' })
}).then(r => r.json());

const qr = await fetch(`https://api.seudominio.com/api/v1/auth/qrcode?sessionId=${session.data.id}`)
  .then(r => r.json());
// qr.data.qrcode é Base64 -> <img src={qr.data.qrcode} />
```

---

## ☁️ Deploy em Produção

### 1. Vercel (API)
```bash
# Instalar Vercel CLI
npm i -g vercel

# Deploy
vercel --prod

# Configurar variáveis no dashboard Vercel:
# SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_BUCKET
# WEBHOOK_URL, WEBHOOK_SECRET (opcional)
```

### 2. Supabase
- Execute `supabase/schema.sql`
- Crie bucket `codevibe-sessions` (privado)
- Configure RLS policies (incluídas no schema)

### 3. Worker Contínuo (Render - Recomendado)
1. Conecte repositório no [Render](https://render.com)
2. New > Web Service
3. Build: `npm ci && npm run build`
4. Start: `npm run start:worker`
5. Env vars: mesmas da Vercel + `WORKER_ENABLED=true`
6. Plan: Free (com limitações) ou Starter $7/mês

**Alternativas:** Railway ($5/mês), Fly.io (~$5/mês), Koolify (self-hosted), VPS próprio

---

## 🔧 Configuração Avançada

### Webhooks
Configure `WEBHOOK_URL` para receber eventos em tempo real:

```json
// Payload enviado para seu endpoint
{
  "event": "message.received",
  "sessionId": "uuid",
  "timestamp": 1700000000000,
  "data": {
    "messageId": "msg_123",
    "from": "5511999999999@s.whatsapp.net",
    "body": "Olá bot!",
    "timestamp": 1700000000
  }
}
```

**Eventos disponíveis:**
- `session.qr_updated`, `session.connected`, `session.disconnected`, `session.error`
- `message.received`, `message.sent`, `message.delivered`, `message.read`

### Multi-sessão
Cada sessão é isolada. O Worker gerencia todas simultaneamente.

### Rate Limiting
Configure no Vercel (Edge Config) ou adicione middleware no Fastify.

---

## 📁 Estrutura do Projeto

```
codevibe-wa/
├── src/
│   ├── config/           # Configuração centralizada
│   ├── adapters/
│   │   └── supabase-auth-state.ts  # Adapter Baileys -> Supabase Storage
│   ├── services/
│   │   └── connection-manager.ts   # Multi-sessão, eventos, QR, reconexão
│   ├── routes/
│   │   └── api.ts        # Rotas REST /api/v1/*
│   ├── workers/
│   │   └── continuous-worker.ts    # Worker 24/7 (Render/Railway)
│   ├── types/            # TypeScript types
│   ├── index.ts          # Entry point API (Vercel compatible)
│   └── vercel.ts         # Vercel serverless handler
├── supabase/
│   └── schema.sql        # Schema PostgreSQL + Storage policies
├── examples/
│   ├── python_client.py  # Cliente Python completo
│   └── php_client.php    # Cliente PHP completo
├── Dockerfile            # Docker para Worker
├── vercel.json           # Config Vercel
├── .env.example          # Variáveis de ambiente
└── package.json
```

---

## 🤝 Contribuindo

1. Fork o projeto
2. Crie branch: `git checkout -b feature/nova-funcionalidade`
3. Commit: `git commit -m 'feat: adiciona X'`
4. Push: `git push origin feature/nova-funcionalidade`
5. Abra Pull Request

---

## 📄 Licença

MIT License - veja [LICENSE](LICENSE)

---

## 🏢 Lutchi Enterprise Systems

Desenvolvido por **Luís Lutchi** — CEO/Founder LES  
🌐 https://lutchi.vercel.app  
📧 contato@lutchi.vercel.app

> **CodeVibe WA** — WhatsApp automation for any stack.