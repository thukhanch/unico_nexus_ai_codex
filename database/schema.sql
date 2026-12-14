-- Agente Universal Matriz — Schema v3.0
-- Consolidado das migrations 001-003 e 005-019
-- Host: Neon PostgreSQL
-- Data: 2026-11-17
--
-- Este arquivo representa o estado FINAL do banco após aplicar
-- sequencialmente todas as migrations de 001 a 019.
-- Apenas DDL (CREATE TABLE, CREATE INDEX, RLS). Sem INSERTs.
--
-- Roles esperadas:
--   app_user   — NOBYPASSRLS, usada pela aplicação (sujeita ao RLS)
--   admin_user — BYPASSRLS, usada para operações administrativas
--
-- RLS: modo STRICT — acesso negado quando app.tenant_id não está definido.
--      Admin acessa via admin_user (BYPASSRLS).

-- ============================================================
-- SCHEMA_MIGRATIONS — Controle de versão do banco
-- ============================================================
CREATE TABLE IF NOT EXISTS schema_migrations (
    version TEXT PRIMARY KEY,
    description TEXT,
    applied_at TIMESTAMP DEFAULT NOW()
);

-- ============================================================
-- TENANTS — Configuração de cada profissional/clínica
-- ============================================================
CREATE TABLE IF NOT EXISTS tenants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    specialty TEXT,
    config JSONB NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'trial')),
    -- API key management (migrations 005, 010)
    api_key_hash TEXT,
    api_key_expires_at TIMESTAMP,
    api_key_previous_hash TEXT,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tenants_status ON tenants(status);

-- ============================================================
-- MESSAGES — Buffer temporário de mensagens
-- ============================================================
CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    source_id TEXT NOT NULL,
    content TEXT,
    message_type TEXT NOT NULL DEFAULT 'text' CHECK (message_type IN ('text', 'audio', 'image', 'document')),
    role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'assistant', 'system')),
    status INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_source_tenant ON messages(source_id, tenant_id);
CREATE INDEX IF NOT EXISTS idx_messages_created ON messages(created_at);

-- ============================================================
-- CONVERSATION_HISTORY — Histórico persistido de conversas
-- ============================================================
CREATE TABLE IF NOT EXISTS conversation_history (
    id SERIAL PRIMARY KEY,
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    source_id TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    content TEXT NOT NULL,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_history_source_tenant ON conversation_history(source_id, tenant_id);
CREATE INDEX IF NOT EXISTS idx_history_created ON conversation_history(created_at DESC);

-- ============================================================
-- APPOINTMENTS — Registro de agendamentos
-- ============================================================
CREATE TABLE IF NOT EXISTS appointments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    source_id TEXT NOT NULL,
    patient_name TEXT NOT NULL,
    complaint TEXT,
    insurance TEXT,
    phone TEXT,
    appointment_date DATE NOT NULL,
    time_start TIME NOT NULL,
    time_end TIME NOT NULL,
    calendar_event_id TEXT,
    status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled', 'no_show', 'completed')),
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_appointments_tenant_date ON appointments(tenant_id, appointment_date);
CREATE INDEX IF NOT EXISTS idx_appointments_source ON appointments(source_id);

-- ============================================================
-- FEEDBACK — NPS e satisfação pós-atendimento
-- ============================================================
CREATE TABLE IF NOT EXISTS feedback (
    id SERIAL PRIMARY KEY,
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    source_id TEXT NOT NULL,
    appointment_id UUID REFERENCES appointments(id),
    score INTEGER CHECK (score BETWEEN 0 AND 10),
    comment TEXT,
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_feedback_tenant ON feedback(tenant_id);

-- ============================================================
-- AGENTS — Configuração de agentes por tenant
-- ============================================================
CREATE TABLE IF NOT EXISTS agents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    name TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'assistant',
    config JSONB NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'active',
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agents_tenant ON agents(tenant_id);

-- ============================================================
-- CONVERSATIONS — Sessões de conversa ativas
-- ============================================================
CREATE TABLE IF NOT EXISTS conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    source_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    started_at TIMESTAMP DEFAULT NOW(),
    last_message_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_conversations_tenant_source ON conversations(tenant_id, source_id);

-- ============================================================
-- USERS — Pacientes/clientes registrados
-- ============================================================
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    source_id TEXT NOT NULL,
    name TEXT,
    phone TEXT,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_tenant_source ON users(tenant_id, source_id);

-- ============================================================
-- RATE_LIMITS — Controle de flood por source_id
-- ============================================================
CREATE TABLE IF NOT EXISTS rate_limits (
    id SERIAL PRIMARY KEY,
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    source_id TEXT NOT NULL,
    message_count INTEGER NOT NULL DEFAULT 1,
    window_start TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_tenant_source ON rate_limits(tenant_id, source_id);

-- ============================================================
-- AUDIT_LOG — Audit trail imutável (v2 BIGSERIAL, migration 018)
-- ============================================================
CREATE TABLE IF NOT EXISTS audit_log (
    id BIGSERIAL PRIMARY KEY,
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    details JSONB,
    performed_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_log_tenant_action ON audit_log(tenant_id, action, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_entity ON audit_log(entity_type, entity_id);

-- ============================================================
-- AVAILABILITY_CACHE — Cache de slots consultados
-- ============================================================
CREATE TABLE IF NOT EXISTS availability_cache (
    id SERIAL PRIMARY KEY,
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    date DATE NOT NULL,
    slots JSONB NOT NULL DEFAULT '[]',
    fetched_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_availability_cache_tenant_date ON availability_cache(tenant_id, date);


-- ============================================================
-- KNOWLEDGE_BASE — Base de conhecimento por tenant
-- ============================================================
CREATE TABLE IF NOT EXISTS knowledge_base (
    id SERIAL PRIMARY KEY,
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    category TEXT,
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_knowledge_base_tenant ON knowledge_base(tenant_id);

-- ============================================================
-- LLM_INTERACTIONS — Log de chamadas ao LLM
-- ============================================================
CREATE TABLE IF NOT EXISTS llm_interactions (
    id SERIAL PRIMARY KEY,
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    source_id TEXT,
    model TEXT NOT NULL,
    tokens_in INTEGER,
    tokens_out INTEGER,
    latency_ms INTEGER,
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_llm_interactions_tenant ON llm_interactions(tenant_id);

-- ============================================================
-- REACTIVATION_LOG — Registro de reativações enviadas
-- ============================================================
CREATE TABLE IF NOT EXISTS reactivation_log (
    id SERIAL PRIMARY KEY,
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    source_id TEXT NOT NULL,
    sent_at TIMESTAMP DEFAULT NOW(),
    channel TEXT NOT NULL DEFAULT 'whatsapp'
);

CREATE INDEX IF NOT EXISTS idx_reactivation_log_tenant ON reactivation_log(tenant_id);

-- ============================================================
-- SESSOES_ATENDIMENTO — Sessões de atendimento (legado)
-- ============================================================
CREATE TABLE IF NOT EXISTS sessoes_atendimento (
    id SERIAL PRIMARY KEY,
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    source_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'ativa',
    iniciada_em TIMESTAMP DEFAULT NOW(),
    finalizada_em TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_sessoes_atendimento_tenant ON sessoes_atendimento(tenant_id);

-- ============================================================
-- WORKFLOW_LOGS — Log de execuções de workflow
-- ============================================================
CREATE TABLE IF NOT EXISTS workflow_logs (
    id SERIAL PRIMARY KEY,
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    workflow_id TEXT NOT NULL,
    execution_id TEXT,
    status TEXT NOT NULL,
    error_message TEXT,
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workflow_logs_tenant ON workflow_logs(tenant_id);

-- ============================================================
-- CONSENT_RECORDS — Registros de consentimento LGPD
-- (source_id renomeado de chat_id na migration 017)
-- ============================================================
CREATE TABLE IF NOT EXISTS consent_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    source_id TEXT NOT NULL,
    channel TEXT NOT NULL DEFAULT 'whatsapp',
    consent_given BOOLEAN NOT NULL,
    consent_text TEXT NOT NULL,
    consent_version TEXT NOT NULL DEFAULT '2.0',
    response_raw TEXT,
    ip_address TEXT,
    collected_at TIMESTAMP NOT NULL DEFAULT NOW(),
    revoked_at TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_consent_records_tenant_source ON consent_records(tenant_id, source_id);
CREATE INDEX IF NOT EXISTS idx_consent_records_collected ON consent_records(collected_at);

-- ============================================================
-- MODERATION_LOG — Log de moderação de conteúdo
-- (source_id renomeado de chat_id na migration 017)
-- ============================================================
CREATE TABLE IF NOT EXISTS moderation_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    source_id TEXT NOT NULL,
    message_text TEXT NOT NULL,
    category TEXT NOT NULL,
    confidence NUMERIC(3,2) NOT NULL,
    blocked BOOLEAN NOT NULL DEFAULT false,
    action_taken TEXT NOT NULL DEFAULT 'allow',
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_moderation_log_tenant_source ON moderation_log(tenant_id, source_id);

-- ============================================================
-- TOOL_CALLS — Registro de chamadas de tools do agente (migration 006)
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

CREATE INDEX IF NOT EXISTS idx_tool_calls_tenant ON tool_calls(tenant_id);
CREATE INDEX IF NOT EXISTS idx_tool_calls_session ON tool_calls(session_id);
CREATE INDEX IF NOT EXISTS idx_tool_calls_tool_name ON tool_calls(tool_name);
CREATE INDEX IF NOT EXISTS idx_tool_calls_created ON tool_calls(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tool_calls_status ON tool_calls(status) WHERE status != 'success';

-- ============================================================
-- CHANNELS — Canais de comunicação por tenant (migration 006)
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

CREATE INDEX IF NOT EXISTS idx_channels_tenant ON channels(tenant_id);

-- ============================================================
-- RATE_LIMIT_EVENTS — Rate limiting persistente (migration 008)
-- ============================================================
CREATE TABLE IF NOT EXISTS rate_limit_events (
    id BIGSERIAL PRIMARY KEY,
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    source_id TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_events_lookup ON rate_limit_events(source_id, tenant_id, created_at DESC);

-- ============================================================
-- AUDIT_LOG_ACCESS — Auditoria de acesso a dados pessoais LGPD Art. 46 (migration 012)
-- ============================================================
CREATE TABLE IF NOT EXISTS audit_log_access (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    actor TEXT NOT NULL,
    actor_type TEXT NOT NULL DEFAULT 'system' CHECK (actor_type IN ('patient', 'admin', 'system', 'operator')),
    action TEXT NOT NULL CHECK (action IN ('read', 'export', 'delete', 'update', 'consent_grant', 'consent_revoke')),
    resource_type TEXT NOT NULL,
    resource_id TEXT,
    source_id TEXT,
    details JSONB DEFAULT '{}',
    ip_address TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_access_tenant ON audit_log_access(tenant_id);
CREATE INDEX IF NOT EXISTS idx_audit_access_source ON audit_log_access(source_id);
CREATE INDEX IF NOT EXISTS idx_audit_access_actor ON audit_log_access(actor);
CREATE INDEX IF NOT EXISTS idx_audit_access_created ON audit_log_access(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_access_action ON audit_log_access(action);

-- ============================================================
-- SECURITY_INCIDENTS — Registro de incidentes de segurança LGPD Art. 48 (migration 013)
-- Sem RLS: tabela administrativa (apenas admin_user acessa)
-- ============================================================
CREATE TABLE IF NOT EXISTS security_incidents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    severity TEXT NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low')),
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'contained', 'resolved', 'closed')),
    title TEXT NOT NULL,
    description TEXT,
    data_affected TEXT,
    subjects_affected INTEGER,
    detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    contained_at TIMESTAMPTZ,
    resolved_at TIMESTAMPTZ,
    closed_at TIMESTAMPTZ,
    root_cause TEXT,
    measures_taken TEXT,
    anpd_notified BOOLEAN DEFAULT false,
    anpd_protocol TEXT,
    subjects_notified BOOLEAN DEFAULT false,
    notification_channel TEXT,
    reported_by TEXT,
    details JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_incidents_severity ON security_incidents(severity);
CREATE INDEX IF NOT EXISTS idx_incidents_status ON security_incidents(status) WHERE status != 'closed';
CREATE INDEX IF NOT EXISTS idx_incidents_detected ON security_incidents(detected_at DESC);

-- ============================================================
-- MESSAGE_BUFFER — Buffer de mensagens para dedup (migration 016)
-- ============================================================
CREATE TABLE IF NOT EXISTS message_buffer (
    id BIGSERIAL PRIMARY KEY,
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    source_id TEXT NOT NULL,
    content TEXT NOT NULL,
    message_type TEXT NOT NULL DEFAULT 'text',
    execution_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    processed BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_message_buffer_lookup ON message_buffer(source_id, tenant_id, processed, created_at DESC);

-- ============================================================
-- ROW LEVEL SECURITY — Habilitar RLS + FORCE em todas as tabelas multi-tenant
-- ============================================================

ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenants FORCE ROW LEVEL SECURITY;

ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages FORCE ROW LEVEL SECURITY;

ALTER TABLE conversation_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversation_history FORCE ROW LEVEL SECURITY;

ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments FORCE ROW LEVEL SECURITY;

ALTER TABLE feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE feedback FORCE ROW LEVEL SECURITY;

ALTER TABLE agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE agents FORCE ROW LEVEL SECURITY;

ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversations FORCE ROW LEVEL SECURITY;

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;

ALTER TABLE rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE rate_limits FORCE ROW LEVEL SECURITY;

ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log FORCE ROW LEVEL SECURITY;

ALTER TABLE availability_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE availability_cache FORCE ROW LEVEL SECURITY;


ALTER TABLE knowledge_base ENABLE ROW LEVEL SECURITY;
ALTER TABLE knowledge_base FORCE ROW LEVEL SECURITY;

ALTER TABLE llm_interactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE llm_interactions FORCE ROW LEVEL SECURITY;

ALTER TABLE reactivation_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE reactivation_log FORCE ROW LEVEL SECURITY;

ALTER TABLE sessoes_atendimento ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessoes_atendimento FORCE ROW LEVEL SECURITY;

ALTER TABLE workflow_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE workflow_logs FORCE ROW LEVEL SECURITY;

ALTER TABLE consent_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE consent_records FORCE ROW LEVEL SECURITY;

ALTER TABLE moderation_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE moderation_log FORCE ROW LEVEL SECURITY;

ALTER TABLE tool_calls ENABLE ROW LEVEL SECURITY;
ALTER TABLE tool_calls FORCE ROW LEVEL SECURITY;

ALTER TABLE channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE channels FORCE ROW LEVEL SECURITY;

ALTER TABLE rate_limit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE rate_limit_events FORCE ROW LEVEL SECURITY;

ALTER TABLE audit_log_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log_access FORCE ROW LEVEL SECURITY;

ALTER TABLE message_buffer ENABLE ROW LEVEL SECURITY;
ALTER TABLE message_buffer FORCE ROW LEVEL SECURITY;

-- security_incidents: SEM RLS (tabela administrativa, apenas admin_user com BYPASSRLS)

-- ============================================================
-- RLS POLICIES — Strict mode (migration 019)
-- Nega acesso quando app.tenant_id não está definido ou vazio.
-- Admin acessa via admin_user (BYPASSRLS).
-- ============================================================

-- tenants: filtra por id (não tenant_id)
CREATE POLICY strict_tenant_tenants ON tenants FOR ALL
    USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_messages ON messages FOR ALL
    USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_conversation_history ON conversation_history FOR ALL
    USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_appointments ON appointments FOR ALL
    USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_feedback ON feedback FOR ALL
    USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_agents ON agents FOR ALL
    USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_conversations ON conversations FOR ALL
    USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_users ON users FOR ALL
    USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_rate_limits ON rate_limits FOR ALL
    USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_audit_log ON audit_log FOR ALL
    USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_availability_cache ON availability_cache FOR ALL
    USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));


CREATE POLICY strict_tenant_knowledge_base ON knowledge_base FOR ALL
    USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_llm_interactions ON llm_interactions FOR ALL
    USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_reactivation_log ON reactivation_log FOR ALL
    USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_sessoes_atendimento ON sessoes_atendimento FOR ALL
    USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_workflow_logs ON workflow_logs FOR ALL
    USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_consent_records ON consent_records FOR ALL
    USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_moderation_log ON moderation_log FOR ALL
    USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_tool_calls ON tool_calls FOR ALL
    USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_channels ON channels FOR ALL
    USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_rate_limit_events ON rate_limit_events FOR ALL
    USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_audit_log_access ON audit_log_access FOR ALL
    USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY strict_tenant_message_buffer ON message_buffer FOR ALL
    USING (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true))
    WITH CHECK (current_setting('app.tenant_id', true) IS NOT NULL AND current_setting('app.tenant_id', true) != '' AND tenant_id::text = current_setting('app.tenant_id', true));

-- ============================================================
-- FIM DO SCHEMA v3.0
-- ============================================================