-- Migration 013: Registro de Incidentes de Segurança
-- Data: 2026-05-31
-- Objetivo: Registrar incidentes conforme LGPD Art. 48 (retenção 5 anos)

BEGIN;

CREATE TABLE IF NOT EXISTS security_incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  severity TEXT NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'contained', 'resolved', 'closed')),
  title TEXT NOT NULL,
  description TEXT,
  data_affected TEXT,               -- categorias de dados afetados
  subjects_affected INTEGER,        -- quantidade estimada de titulares
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  contained_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  root_cause TEXT,
  measures_taken TEXT,
  anpd_notified BOOLEAN DEFAULT false,
  anpd_protocol TEXT,               -- número do protocolo ANPD
  subjects_notified BOOLEAN DEFAULT false,
  notification_channel TEXT,
  reported_by TEXT,
  details JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Índices
CREATE INDEX IF NOT EXISTS idx_incidents_severity ON security_incidents(severity);
CREATE INDEX IF NOT EXISTS idx_incidents_status ON security_incidents(status) WHERE status != 'closed';
CREATE INDEX IF NOT EXISTS idx_incidents_detected ON security_incidents(detected_at DESC);

-- Sem RLS — tabela administrativa (apenas admin_user acessa)
-- Não habilitar RLS pois incidentes podem afetar múltiplos tenants

-- Grants apenas para admin
GRANT SELECT, INSERT, UPDATE ON security_incidents TO admin_user;

-- Comentários
COMMENT ON TABLE security_incidents IS 'Registro de incidentes de segurança (LGPD Art. 48). Retenção: 5 anos.';
COMMENT ON COLUMN security_incidents.anpd_notified IS 'Se a ANPD foi notificada (obrigatório em até 3 dias úteis para risco relevante)';
COMMENT ON COLUMN security_incidents.subjects_affected IS 'Quantidade estimada de titulares afetados';

INSERT INTO schema_migrations (version, description, applied_at)
VALUES ('013', 'Registro de incidentes de segurança (LGPD Art. 48)', NOW())
ON CONFLICT (version) DO NOTHING;

COMMIT;
