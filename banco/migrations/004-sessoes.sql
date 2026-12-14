CREATE TABLE public.operators (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    login text NOT NULL UNIQUE
        CHECK (login = lower(btrim(login)) AND login ~ '^[a-z0-9][a-z0-9._@+-]{0,159}$'),
    password_hash text NOT NULL CHECK (length(password_hash) BETWEEN 1 AND 255),
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE public.operator_tenants (
    operator_id uuid NOT NULL REFERENCES public.operators (id) ON DELETE RESTRICT,
    tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE RESTRICT,
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (operator_id, tenant_id)
);

CREATE INDEX operator_tenants_by_tenant
    ON public.operator_tenants (tenant_id, operator_id)
    WHERE status = 'active';
CREATE UNIQUE INDEX operator_tenants_one_active_per_operator
    ON public.operator_tenants (operator_id)
    WHERE status = 'active';

CREATE TABLE public.operator_sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    token_hash bytea NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
    operator_id uuid NOT NULL,
    tenant_id uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz,
    FOREIGN KEY (operator_id, tenant_id)
        REFERENCES public.operator_tenants (operator_id, tenant_id) ON DELETE RESTRICT,
    CHECK (expires_at > created_at AND expires_at <= created_at + interval '8 hours 1 second')
);

CREATE INDEX operator_sessions_expiration
    ON public.operator_sessions (expires_at)
    WHERE revoked_at IS NULL;

CREATE FUNCTION public.revoke_operator_sessions_on_disable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
    IF OLD.status = 'active' AND NEW.status = 'inactive' THEN
        UPDATE public.operator_sessions
           SET revoked_at = clock_timestamp()
         WHERE operator_id = OLD.id AND revoked_at IS NULL;
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER revoke_sessions_when_operator_disabled
AFTER UPDATE OF status ON public.operators
FOR EACH ROW EXECUTE FUNCTION public.revoke_operator_sessions_on_disable();

CREATE FUNCTION public.revoke_membership_sessions_on_disable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
    IF OLD.status = 'active' AND NEW.status = 'inactive' THEN
        UPDATE public.operator_sessions
           SET revoked_at = clock_timestamp()
         WHERE operator_id = OLD.operator_id
           AND tenant_id = OLD.tenant_id
           AND revoked_at IS NULL;
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER revoke_sessions_when_membership_disabled
AFTER UPDATE OF status ON public.operator_tenants
FOR EACH ROW EXECUTE FUNCTION public.revoke_membership_sessions_on_disable();

CREATE FUNCTION public.revoke_tenant_sessions_on_disable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
    IF OLD.status = 'active' AND NEW.status = 'inactive' THEN
        UPDATE public.operator_sessions
           SET revoked_at = clock_timestamp()
         WHERE tenant_id = OLD.id AND revoked_at IS NULL;
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER revoke_sessions_when_tenant_disabled
AFTER UPDATE OF status ON public.tenants
FOR EACH ROW EXECUTE FUNCTION public.revoke_tenant_sessions_on_disable();

REVOKE ALL ON public.operators, public.operator_tenants, public.operator_sessions FROM PUBLIC;
REVOKE ALL ON FUNCTION public.revoke_operator_sessions_on_disable(),
    public.revoke_membership_sessions_on_disable(),
    public.revoke_tenant_sessions_on_disable() FROM PUBLIC;
