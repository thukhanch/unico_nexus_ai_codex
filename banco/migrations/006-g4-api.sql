-- G4: role-aware API authority and durable command idempotency.
ALTER TABLE public.operator_tenants
    ADD COLUMN role text NOT NULL DEFAULT 'owner'
        CHECK (role IN ('owner', 'admin', 'operator', 'viewer'));

ALTER TABLE public.audit_events
    ADD COLUMN actor_kind text NOT NULL DEFAULT 'unknown'
        CHECK (actor_kind IN ('unknown', 'operator', 'executor', 'system')),
    ADD COLUMN actor_ref text;

UPDATE public.audit_events
SET actor_ref = actor_id::text
WHERE actor_id IS NOT NULL;

CREATE TABLE public.api_command_receipts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id),
    actor_kind text NOT NULL CHECK (actor_kind IN ('operator', 'executor', 'system')),
    actor_ref text NOT NULL CHECK (length(actor_ref) BETWEEN 1 AND 160),
    idempotency_key text NOT NULL CHECK (idempotency_key ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'),
    request_hash bytea NOT NULL CHECK (octet_length(request_hash) = 32),
    response_status smallint NOT NULL CHECK (response_status BETWEEN 200 AND 599),
    response_body jsonb NOT NULL CHECK (jsonb_typeof(response_body) = 'object'),
    correlation_id uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (tenant_id, actor_kind, actor_ref, idempotency_key)
);

CREATE INDEX api_command_receipts_correlation
    ON public.api_command_receipts (tenant_id, correlation_id, created_at);

REVOKE ALL ON public.api_command_receipts FROM PUBLIC;
