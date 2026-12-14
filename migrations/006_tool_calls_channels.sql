-- Migration 006: Tool Calls & Channels
-- Data: 2026-05-29
-- Contexto: Registra chamadas de tools do agente para auditoria, debugging e analytics.
--           Adiciona tabela channels para suporte futuro multi-canal.
-- Altera: Cria tabelas tool_calls e channels com RLS por tenant_id.

-- ============================================================
-- PARTE 1: tool_calls — Registro de chamadas de tools do agente
-- ============================================================

CREATE TABLE IF NOT EXISTS tool_calls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  session_id UUID,
  source_id TEXT NOT NULL,
  tool_name TEXT NOT NULL,
  tool_input JSONB DEFAULT '{}',
  tool_output JSONB DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'success' CHECK (status IN ('success', 'error', 'timeout')),
  duration_ms INTEGER,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Índices para queries frequentes
CREATE INDEX IF NOT EXISTS idx_tool_calls_tenant ON tool_calls(tenant_id);
CREATE INDEX IF NOT EXISTS idx_tool_calls_session ON tool_calls(session_id);
CREATE INDEX IF NOT EXISTS idx_tool_calls_tool_name ON tool_calls(tool_name);
CREATE INDEX IF NOT EXISTS idx_tool_calls_created ON tool_calls(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tool_calls_status ON tool_calls(status) WHERE status != 'success';

-- RLS: isolamento por tenant
ALTER TABLE tool_calls ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'tool_calls' AND policyname = 'tool_calls_tenant_isolation'
  ) THEN
    CREATE POLICY tool_calls_tenant_isolation ON tool_calls
      USING (tenant_id = current_setting('app.current_tenant_id')::UUID);
  END IF;
END $$;

-- Grants para app_user (role padrão da aplicação)
GRANT SELECT, INSERT ON tool_calls TO app_user;

-- Comentários descritivos
COMMENT ON TABLE tool_calls IS 'Registro de chamadas de tools do agente para auditoria e analytics';
COMMENT ON COLUMN tool_calls.source_id IS 'Identificador da fonte/conversa que originou a chamada';
COMMENT ON COLUMN tool_calls.tool_name IS 'Nome da tool: consulta_disponibilidade, cria_agendamento, confirma_consulta, escalonamento_humano';
COMMENT ON COLUMN tool_calls.tool_input IS 'Payload de entrada enviado à tool (JSON)';
COMMENT ON COLUMN tool_calls.tool_output IS 'Payload de resposta da tool (JSON)';
COMMENT ON COLUMN tool_calls.status IS 'Resultado: success | error | timeout';
COMMENT ON COLUMN tool_calls.duration_ms IS 'Tempo de execução da tool em milissegundos';
COMMENT ON COLUMN tool_calls.error_message IS 'Mensagem de erro quando status != success';

-- ============================================================
-- PARTE 2: channels — Suporte futuro multi-canal
-- ============================================================

CREATE TABLE IF NOT EXISTS channels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  channel_type TEXT NOT NULL CHECK (channel_type IN ('whatsapp', 'telegram', 'web')),
  channel_config JSONB DEFAULT '{}',
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Índice por tenant
CREATE INDEX IF NOT EXISTS idx_channels_tenant ON channels(tenant_id);

-- RLS: isolamento por tenant
ALTER TABLE channels ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'channels' AND policyname = 'channels_tenant_isolation'
  ) THEN
    CREATE POLICY channels_tenant_isolation ON channels
      USING (tenant_id = current_setting('app.current_tenant_id')::UUID);
  END IF;
END $$;

-- Grants para app_user
GRANT SELECT, INSERT, UPDATE ON channels TO app_user;

-- Comentários descritivos
COMMENT ON TABLE channels IS 'Canais de comunicação por tenant (WhatsApp, Telegram, Web)';
COMMENT ON COLUMN channels.channel_type IS 'Tipo do canal: whatsapp | telegram | web';
COMMENT ON COLUMN channels.channel_config IS 'Configuração específica do canal (JSON): tokens, números, webhooks';
COMMENT ON COLUMN channels.is_active IS 'Canal ativo/inativo para o tenant';
