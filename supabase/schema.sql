-- CodeVibe WA - Supabase Database Schema
-- Execute no SQL Editor do Supabase

-- ===========================================
-- Tabela de Sessões
-- ===========================================
CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(100) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'disconnected',
  phone_number VARCHAR(20),
  profile_name VARCHAR(100),
  profile_picture_url TEXT,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  last_connected_at TIMESTAMPTZ
);

-- Índices
CREATE INDEX IF NOT EXISTS idx_sessions_status ON sessions(status);
CREATE INDEX IF NOT EXISTS idx_sessions_updated_at ON sessions(updated_at DESC);

-- Trigger para updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ language 'plpgsql';

DROP TRIGGER IF EXISTS update_sessions_updated_at ON sessions;
CREATE TRIGGER update_sessions_updated_at
  BEFORE UPDATE ON sessions
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ===========================================
-- Tabela de Logs de Mensagens
-- ===========================================
CREATE TABLE IF NOT EXISTS message_logs (
  id BIGSERIAL PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  message_id VARCHAR(100) NOT NULL,
  direction VARCHAR(10) NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  from_jid VARCHAR(100),
  to_jid VARCHAR(100),
  body TEXT,
  message_type VARCHAR(50),
  status VARCHAR(20) DEFAULT 'sent',
  timestamp BIGINT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_message_logs_session_id ON message_logs(session_id);
CREATE INDEX IF NOT EXISTS idx_message_logs_message_id ON message_logs(message_id);
CREATE INDEX IF NOT EXISTS idx_message_logs_timestamp ON message_logs(timestamp DESC);

-- ===========================================
-- Tabela de Webhooks (para debug/replay)
-- ===========================================
CREATE TABLE IF NOT EXISTS webhook_logs (
  id BIGSERIAL PRIMARY KEY,
  session_id UUID REFERENCES sessions(id) ON DELETE SET NULL,
  event VARCHAR(50) NOT NULL,
  payload JSONB NOT NULL,
  response_status INTEGER,
  response_body TEXT,
  attempts INTEGER DEFAULT 1,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_webhook_logs_session_id ON webhook_logs(session_id);
CREATE INDEX IF NOT EXISTS idx_webhook_logs_event ON webhook_logs(event);
CREATE INDEX IF NOT EXISTS idx_webhook_logs_created_at ON webhook_logs(created_at DESC);

-- ===========================================
-- Storage Bucket para Sessões Baileys
-- ===========================================
-- Execute no Storage do Supabase ou via CLI:
-- supabase storage buckets create codevibe-sessions --public=false

-- Políticas RLS para o bucket (execute após criar o bucket)
-- INSERT policy
CREATE POLICY "Service role can insert sessions" ON storage.objects
  FOR INSERT TO service_role WITH CHECK (bucket_id = 'codevibe-sessions');

-- SELECT policy
CREATE POLICY "Service role can select sessions" ON storage.objects
  FOR SELECT TO service_role USING (bucket_id = 'codevibe-sessions');

-- UPDATE policy
CREATE POLICY "Service role can update sessions" ON storage.objects
  FOR UPDATE TO service_role USING (bucket_id = 'codevibe-sessions');

-- DELETE policy
CREATE POLICY "Service role can delete sessions" ON storage.objects
  FOR DELETE TO service_role USING (bucket_id = 'codevibe-sessions');

-- ===========================================
-- RLS Policies para tabelas
-- ===========================================
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE message_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE webhook_logs ENABLE ROW LEVEL SECURITY;

-- Service role tem acesso total
CREATE POLICY "Service role full access sessions" ON sessions
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY "Service role full access message_logs" ON message_logs
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY "Service role full access webhook_logs" ON webhook_logs
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- ===========================================
-- Função helper para criar sessão
-- ===========================================
CREATE OR REPLACE FUNCTION create_session(
  p_name VARCHAR,
  p_metadata JSONB DEFAULT '{}'
) RETURNS UUID AS $$
DECLARE
  v_id UUID;
BEGIN
  INSERT INTO sessions (name, metadata)
  VALUES (p_name, p_metadata)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ===========================================
-- View para sessões ativas
-- ===========================================
CREATE OR REPLACE VIEW active_sessions AS
SELECT 
  id,
  name,
  status,
  phone_number,
  profile_name,
  last_connected_at,
  created_at
FROM sessions
WHERE status IN ('connected', 'connecting', 'qr_ready');