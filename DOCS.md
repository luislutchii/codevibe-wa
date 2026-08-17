# CodeVibe WA — Documentação Técnica Completa

> **WhatsApp Automation API via Baileys** — Multi-sessão, Serverless-ready, $0/mês Always Free  
> **Stack:** Oracle Cloud (Worker) + Supabase (DB/Storage) + Vercel (API/Docs)  
> **Desenvolvido por:** Lutchi Enterprise Systems — https://lutchi.vercel.app

---

## 🎯 Visão Geral

O **CodeVibe WA** expõe o poder do **Baileys** (melhor biblioteca WhatsApp Web open-source) via **API REST/HTTP**. Qualquer linguagem (Python, PHP, Go, C#, Java, Ruby, Node.js) passa a ter WhatsApp nativo sem precisar de Node.js no backend principal.

### Problema Resolvido
| Antes | Depois (CodeVibe WA) |
|-------|----------------------|
| Baileys só roda em Node.js | API REST universal — qualquer stack consome |
| Gerenciar WebSocket 24/7 é complexo | Worker isolado no Oracle Cloud (Always Free) |
| Persistência de sessão frágil | Supabase Storage + PostgreSQL (sobrevive a restarts) |
| Deploy complicado | Vercel (API) + Oracle (Worker) + Supabase (Estado) |

---

## 🏗️ Arquitetura

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           SEU SISTEMA (Python, PHP, Go, etc.)              │
│                                                                             │
│   POST   /api/v1/sessions        ← Criar sessão WhatsApp                   │
│   GET    /api/v1/auth/qrcode     ← Obter QR Code (Base64)                  │
│   POST   /api/v1/messages/send   ← Enviar mensagem                         │
│   GET    /api/v1/sessions        ← Listar sessões                          │
└─────────────────────────────┬───────────────────────────────────────────────┘
                              │ HTTPS/REST
                              ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                            VERCEL (Serverless Edge)                        │
│                                                                             │
│  • API REST Fastify (/api/v1/*)                                            │
│  • Documentação Swagger UI (/docs)                                         │
│  • Health Check (/health)                                                  │
│  • Auto-scale, $0/mês, Edge Global                                         │
└─────────────────────────────┬───────────────────────────────────────────────┘
                              │
              ┌───────────────┼───────────────┐
              ▼               ▼               ▼
┌─────────────────────┐ ┌───────────────┐ ┌─────────────────────┐
│  SUPABASE DATABASE  │ │SUPABASE STORAGE│ │  ORACLE CLOUD      │
│  (PostgreSQL)       │ │(codevibe-      │ │  (Always Free)     │
│                     │ │ sessions)      │ │                     │
│ • sessions          │ │                │ │ • 2× VM ARM        │
│ • message_logs      │ │ • sessionId.json│ │ • 4 vCPU / 24 GB   │
│ • webhook_logs      │ │   (creds+keys) │ │ • Worker Baileys   │
│ • pg_cron (keep-    │ │ • BufferJSON   │ │   24/7 Multi-Sessão│
│   alive)            │ │ • RLS Policies │ │ • São Paulo (GRU)  │
└─────────────────────┘ └───────────────┘ └─────────────────────┘
                              │               │
                              └───────────────┘
                                          ▼
                          ┌─────────────────────────────┐
                          │    WHATSAPP SERVERS         │
                          │    (WebSocket Persistente)  │
                          └─────────────────────────────┘
```

---

## 🚀 Quick Start

### Pré-requisitos
- Conta **Supabase** (gratuita)
- Conta **Vercel** (gratuita)  
- Conta **Oracle Cloud** (Always Free — grátis para sempre)
- GitHub account

### 1. Supabase Setup (2 min)
```sql
-- Execute no SQL Editor do Supabase
-- Conteúdo: supabase/schema.sql (criar tabelas + bucket + policies)
```
1. Criar projeto no Supabase
2. Executar `supabase/schema.sql`
3. Storage → Create bucket `codevibe-sessions` (Privado)
4. Copiar: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`

### 2. Vercel Deploy (1 min)
```bash
# Clone o repo
git clone https://github.com/seu-user/codevibe-wa
cd codevibe-wa

# Deploy
vercel --prod
```
Configure Environment Variables no Vercel Dashboard:
```
SUPABASE_URL=https://xxx.supabase.co
SUPABASE_ANON_KEY=eyJ...
SUPABASE_SERVICE_ROLE_KEY=eyJ...
SUPABASE_BUCKET=codevibe-sessions
WEBHOOK_URL=https://seu-sistema.com/webhook/codevibe
WEBHOOK_SECRET=seu-segredo-32-chars
```

### 3. Oracle Cloud Worker (5 min)
```bash
# No Oracle Console:
# 1. Create VM → VM.Standard.A1.Flex → 4 OCPU, 24 GB → Ubuntu 22.04 ARM
# 2. Region: sa-saopaulo-1
# 3. Security List: 22, 3000, 80, 443
# 4. SSH Key: sua chave pública

# Na VM:
ssh ubuntu@<IP>
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker ubuntu && newgrp docker

git clone https://github.com/seu-user/codevibe-wa
cd codevibe-wa

cat > .env <<'EOF'
NODE_ENV=production
WORKER_ENABLED=true
SUPABASE_URL=https://xxx.supabase.co
SUPABASE_SERVICE_ROLE_KEY=eyJ...
SUPABASE_BUCKET=codevibe-sessions
WEBHOOK_URL=https://seu-sistema.com/webhook/codevibe
WEBHOOK_SECRET=seu-segredo-32-chars
EOF

docker compose -f docker-compose.worker.yml up -d --build
curl localhost:3000/health
```

### 4. Keep-Alive (Supabase pg_cron) — 1 min
```sql
-- Execute no SQL Editor do Supabase
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

SELECT cron.schedule(
  'codevibe-worker-keepalive',
  '*/5 * * * *',
  $$
  SELECT net.http_get('https://SEU-WORKER-IP:3000/health');
  $$
);
```

### 5. Teste Ponta-a-Ponta
```bash
# 1. Criar sessão
curl -X POST https://sua-api.vercel.app/api/v1/sessions \
  -H "Content-Type: application/json" \
  -d '{"name": "Bot Vendas"}'

# 2. Obter QR Code (salva como PNG)
# Response: {"data": {"status": "qr_ready", "qrcode": "data:image/png;base64,..."}}

# 3. Escaneie com WhatsApp → status vira "connected"

# 4. Enviar mensagem
curl -X POST https://sua-api.vercel.app/api/v1/messages/send \
  -H "Content-Type: application/json" \
  -d '{"sessionId": "UUID", "number": "5511999999999", "message": "Olá CodeVibe WA!"}'
```

---

## 📡 API Reference

### Base URL
```
Production: https://sua-api.vercel.app/api/v1
Local:      http://localhost:3000/api/v1
```

### Autenticação (Opcional)
```http
Authorization: Bearer SUA_API_KEY
```

---

### Sessões

#### Criar Sessão
```http
POST /sessions
Content-Type: application/json

{
  "name": "Bot Vendas",
  "metadata": { "project": "vendas", "env": "prod" }
}
```

**Response 201:**
```json
{
  "success": true,
  "data": {
    "id": "uuid-v4",
    "name": "Bot Vendas",
    "status": "connecting",
    "createdAt": "2024-01-15T10:30:00Z",
    "updatedAt": "2024-01-15T10:30:00Z",
    "metadata": { "project": "vendas" }
  }
}
```

#### Listar Sessões
```http
GET /sessions
```

#### Status da Sessão
```http
GET /sessions/{sessionId}
```

#### Deletar Sessão (Logout)
```http
DELETE /sessions/{sessionId}
```

#### Reiniciar Sessão (Novo QR)
```http
POST /sessions/{sessionId}/restart
```

---

### Autenticação WhatsApp

#### Obter QR Code
```http
GET /auth/qrcode?sessionId={sessionId}
```

**Response (QR Pronto):**
```json
{
  "success": true,
  "data": {
    "status": "qr_ready",
    "qrcode": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg...",
    "session": { "id": "...", "name": "Bot", "status": "qr_ready" },
    "message": "Escaneie o QR Code com seu WhatsApp"
  }
}
```

**Response (Conectado):**
```json
{
  "success": true,
  "data": {
    "status": "connected",
    "session": { "id": "...", "name": "Bot", "status": "connected" },
    "message": "WhatsApp já está conectado!"
  }
}
```

#### Status de Conexão (Alias)
```http
GET /auth/status?sessionId={sessionId}
```

---

### Mensagens

#### Enviar Mensagem
```http
POST /messages/send
Content-Type: application/json

{
  "sessionId": "uuid-da-sessao",
  "number": "5511999999999",
  "message": "Olá via CodeVibe WA!",
  "options": {
    "quotedMessageId": "opcional-para-resposta"
  }
}
```

**Response:**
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

### Health Check
```http
GET /health
```

**Response:**
```json
{
  "status": "ok",
  "timestamp": "2024-01-15T10:30:00Z",
  "sessions": { "total": 5, "connected": 3 }
}
```

---

### Documentação Interativa
```
Swagger UI: https://sua-api.vercel.app/docs
OpenAPI Spec: https://sua-api.vercel.app/docs/json
```

---

## 💻 Exemplos de Uso

### cURL
```bash
# Criar sessão
curl -X POST https://api.seudominio.com/api/v1/sessions \
  -H "Content-Type: application/json" \
  -d '{"name": "Meu Bot"}'

# QR Code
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
client.wait_for_connection(session.id)  # Salva QR como PNG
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
const session = await fetch('https://api.seudominio.com/api/v1/sessions', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ name: 'Meu Bot' })
}).then(r => r.json());

const qr = await fetch(`https://api.seudominio.com/api/v1/auth/qrcode?sessionId=${session.data.id}`)
  .then(r => r.json());
// qr.data.qrcode → <img src={qr.data.qrcode} />
```

---

## 🔄 Webhooks (Eventos em Tempo Real)

Configure `WEBHOOK_URL` no worker para receber eventos:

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
| Evento | Descrição |
|--------|-----------|
| `session.qr_updated` | QR Code gerado/atualizado |
| `session.connected` | WhatsApp conectado |
| `session.disconnected` | Desconectado |
| `session.error` | Erro na sessão |
| `message.received` | Mensagem recebida |
| `message.sent` | Mensagem enviada |
| `message.delivered` | Entregue (dois checks) |
| `message.read` | Lida (azul) |

**Validação de assinatura:**
```http
X-CodeVibe-Signature: sha256=abc123...
```
```python
import hmac, hashlib
expected = hmac.new(WEBHOOK_SECRET.encode(), json.dumps(payload).encode(), hashlib.sha256).hexdigest()
assert hmac.compare_digest(f"sha256={expected}", signature_header)
```

---

## 🐳 Deploy Local (Docker)

```bash
# API + Worker + Supabase Local (via CLI)
docker compose up -d

# Serviços:
# - API: http://localhost:3000
# - Worker: background (logs: docker compose logs -f worker)
# - Supabase: http://localhost:54321 (Studio)
```

---

## 📊 Capacidade & Limites

| Recurso | Limite (Oracle Always Free) |
|---------|----------------------------|
| **VMs ARM** | 2× (4 vCPU / 24 GB cada) |
| **Sessões Baileys simultâneas** | 200-400+ |
| **Mensagens/dia** | 500k+ |
| **Block Storage** | 200 GB |
| **Outbound Data** | 10 TB/mês |
| **Load Balancer** | 1 (10 Mbps) |
| **Object Storage** | 10 GB |

| Recurso | Limite (Supabase Free) |
|---------|------------------------|
| **Database** | 500 MB |
| **Storage** | 1 GB |
| **Realtime** | 200 conexões simultâneas |
| **Edge Functions** | 500k invocações/mês |

| Recurso | Limite (Vercel Free) |
|---------|----------------------|
| **Serverless Functions** | 100 GB-hours/mês |
| **Edge Functions** | 500k invocações/mês |
| **Bandwidth** | 100 GB/mês |

---

## 🛠️ Troubleshooting

### Worker não conecta ao WhatsApp
```bash
# 1. Verifique logs
docker compose -f docker-compose.worker.yml logs -f worker

# 2. Verifique saúde
curl http://worker-ip:3000/health

# 3. Verifique Supabase connectivity
# Worker precisa acessar: https://xxx.supabase.co (443)
```

### QR Code não aparece
- Verifique se `WORKER_ENABLED=true` no .env
- Worker precisa estar rodando (`docker compose ps`)
- Polling: GET `/auth/qrcode` a cada 3s até `qr_ready`

### Sessão cai toda hora
- Verifique keep-alive pg_cron rodando a cada 5min
- Oracle VM não deve dormir (Always Free não dorme)
- Verifique `maxReconnectAttempts` no connection-manager

### Mensagens não chegam
- Confirme `session.status === "connected"`
- Número no formato: `5511999999999` (sem +, sem espaços)
- Verifique webhook logs no Supabase (`webhook_logs` table)

---

## 🔐 Segurança

- **API Keys:** Opcional, via `Authorization: Bearer`
- **Webhook Signature:** HMAC-SHA256 (header `X-CodeVibe-Signature`)
- **Supabase RLS:** Service Role only para worker; Anon para clientes
- **Storage:** Bucket privado, policies apenas para service_role
- **Network:** Worker só outbound (WhatsApp + Supabase); API no Vercel (edge)
- **Secrets:** Nunca commitar `.env`; usar GitHub/Vercel/Oracle Secrets

---

## 📈 Monitoramento

### Health Check (pg_cron + Uptime Kuma)
```bash
# Supabase pg_cron: ping a cada 5min
# Uptime Kuma: monitor HTTP GET /health a cada 1min
```

### Logs Estruturados
```bash
# Worker logs (Pino JSON)
docker compose logs -f worker | jq .

# Supabase Logs: Dashboard → Logs → Database/Storage/Functions
```

### Métricas Chave
| Métrica | Alerta |
|---------|--------|
| Sessões conectadas < esperado | Worker down ou WhatsApp ban |
| Latência /health > 5s | Worker sobrecarregado |
| message_logs.status = failed | WhatsApp rate limit ou ban |
| pg_cron job falhou | Keep-alive quebrado |

---

## 🤝 Contribuindo

```bash
# 1. Fork
# 2. Branch: git checkout -b feature/nova-funcionalidade
# 3. Commit: git commit -m 'feat: adiciona X'
# 4. Push: git push origin feature/nova-funcionalidade
# 5. Pull Request
```

**Padrões:**
- TypeScript strict + ESLint + Prettier
- Testes antes de PR
- Documentação atualizada (README + OpenAPI)
- Commits convencionais (`feat:`, `fix:`, `docs:`, `refactor:`)

---

## 📄 Licença

MIT License — veja [LICENSE](LICENSE)

---

## 🏢 Lutchi Enterprise Systems

**CEO/Founder:** Luís Lutchi  
**Website:** https://lutchi.vercel.app  
**Email:** contato@lutchi.vercel.app  

> **CodeVibe WA** — WhatsApp automation for any stack.