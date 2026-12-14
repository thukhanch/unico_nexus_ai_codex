CREATE TABLE nexus.envelope_executors (
    environment text NOT NULL CHECK (environment IN ('local','integracao','staging','producao')),
    executor_id text NOT NULL CHECK (executor_id ~ '^[a-z][a-z0-9]{0,31}$'),
    tenant_id uuid NOT NULL,
    channel_account_id uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (environment, executor_id),
    FOREIGN KEY (tenant_id, channel_account_id)
        REFERENCES public.channel_accounts (tenant_id, id),
    UNIQUE (environment, executor_id, tenant_id, channel_account_id)
);

CREATE FUNCTION nexus.reject_envelope_executor_rebind() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    IF (OLD.environment, OLD.executor_id, OLD.tenant_id, OLD.channel_account_id)
       IS DISTINCT FROM
       (NEW.environment, NEW.executor_id, NEW.tenant_id, NEW.channel_account_id) THEN
        RAISE EXCEPTION USING ERRCODE = '23514',
            MESSAGE = 'Envelope executor identity is immutable';
    END IF;
    RETURN NEW;
END
$$;

CREATE TRIGGER envelope_executor_identity_immutable
    BEFORE UPDATE ON nexus.envelope_executors
    FOR EACH ROW EXECUTE FUNCTION nexus.reject_envelope_executor_rebind();

COMMENT ON TABLE nexus.envelope_executors IS
    'One immutable tenant/channel-account binding per environment and executor. Use a new executor ID to change ownership.';

CREATE TABLE nexus.envelope_credentials (
    environment text NOT NULL,
    key_id text NOT NULL CHECK (key_id ~ '^[a-z][a-z0-9]{0,31}$'),
    executor_id text NOT NULL,
    valid_from timestamptz NOT NULL,
    valid_until timestamptz,
    revoked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (environment, key_id),
    UNIQUE (environment, executor_id, key_id),
    FOREIGN KEY (environment, executor_id)
        REFERENCES nexus.envelope_executors (environment, executor_id),
    CHECK (valid_until IS NULL OR valid_until > valid_from)
);

COMMENT ON TABLE nexus.envelope_credentials IS
    'Envelope v1 key metadata only. Key bytes are supplied to the API through a uniquely composed environment/secret reference and never stored in PostgreSQL.';

CREATE INDEX envelope_credentials_active
    ON nexus.envelope_credentials (environment, executor_id, valid_from, valid_until)
    WHERE revoked_at IS NULL;

CREATE TABLE nexus.envelope_request_receipts (
    environment text NOT NULL,
    executor_id text NOT NULL,
    request_id text NOT NULL CHECK (request_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'),
    key_id text NOT NULL,
    expires_at bigint NOT NULL,
    received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (environment, executor_id, request_id),
    FOREIGN KEY (environment, executor_id, key_id)
        REFERENCES nexus.envelope_credentials (environment, executor_id, key_id)
);

CREATE INDEX envelope_request_receipts_expiry
    ON nexus.envelope_request_receipts (expires_at);

COMMENT ON TABLE nexus.envelope_request_receipts IS
    'Replay guard keyed by environment, executor and request_id across all key IDs. Routine cleanup: DELETE rows with expires_at <= floor(extract(epoch FROM clock_timestamp()))::bigint, in bounded batches; the API also removes an expired matching ID before reuse.';

CREATE FUNCTION nexus.prune_envelope_request_receipts(p_limit integer DEFAULT 1000)
RETURNS bigint
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
    removed bigint;
    batch_limit integer := greatest(1, least(coalesce(p_limit, 1000), 10000));
BEGIN
    WITH expired AS MATERIALIZED (
        SELECT ctid
          FROM nexus.envelope_request_receipts
         WHERE expires_at <= floor(extract(epoch FROM clock_timestamp()))::bigint
         ORDER BY expires_at
         LIMIT batch_limit
         FOR UPDATE SKIP LOCKED
    )
    DELETE FROM nexus.envelope_request_receipts AS receipt
     USING expired
     WHERE receipt.ctid = expired.ctid;
    GET DIAGNOSTICS removed = ROW_COUNT;
    RETURN removed;
END
$$;

COMMENT ON FUNCTION nexus.prune_envelope_request_receipts(integer) IS
    'Run periodically as nexus_api; removes at most 10000 expired replay receipts per call without waiting on concurrent admissions.';
