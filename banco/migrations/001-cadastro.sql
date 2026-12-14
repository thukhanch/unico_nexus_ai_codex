-- Applied by the migration runner inside its transaction, as nexus_api.
CREATE SCHEMA nexus;
REVOKE ALL ON SCHEMA nexus FROM PUBLIC;

CREATE FUNCTION public.cadastro_valid_timezone(zone_name text) RETURNS boolean
LANGUAGE sql STABLE STRICT SET search_path = pg_catalog AS $$
    SELECT EXISTS (SELECT FROM pg_timezone_names WHERE name = zone_name)
$$;

CREATE TABLE public.tenants (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (btrim(name) <> ''),
    display_name text NOT NULL CHECK (btrim(display_name) <> ''),
    kind text NOT NULL CHECK (btrim(kind) <> ''),
    timezone text NOT NULL CHECK (public.cadastro_valid_timezone(timezone)),
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE TABLE public.tenant_settings (
    tenant_id uuid PRIMARY KEY REFERENCES public.tenants,
    template_family text NOT NULL CHECK (btrim(template_family) <> ''),
    template_version text NOT NULL CHECK (btrim(template_version) <> ''),
    administrative_data jsonb NOT NULL CHECK (jsonb_typeof(administrative_data) = 'object'),
    reminder_policy jsonb CHECK (jsonb_typeof(reminder_policy) = 'object'),
    handoff_destination text,
    summary_destination text,
    created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE TABLE public.channel_accounts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants,
    provider text NOT NULL CHECK (btrim(provider) <> ''),
    instance_name text NOT NULL CHECK (btrim(instance_name) <> ''),
    credential_ref text NOT NULL CHECK (btrim(credential_ref) <> ''),
    public_number text,
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (provider, instance_name)
);

CREATE TABLE public.professionals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants,
    display_name text NOT NULL CHECK (btrim(display_name) <> ''),
    professional_type text NOT NULL CHECK (btrim(professional_type) <> ''),
    specialty_label text,
    timezone text CHECK (public.cadastro_valid_timezone(timezone)),
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    UNIQUE (tenant_id, id)
);

CREATE TABLE public.services (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants,
    name text NOT NULL CHECK (btrim(name) <> ''),
    description text,
    duration_minutes integer NOT NULL CHECK (duration_minutes > 0),
    price_cents integer CHECK (price_cents >= 0),
    currency text CHECK (currency ~ '^[A-Z]{3}$'),
    preparation_instructions text,
    cancellation_policy text,
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    UNIQUE (tenant_id, id),
    CHECK ((price_cents IS NULL) = (currency IS NULL))
);

CREATE TABLE public.professional_services (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL,
    professional_id uuid NOT NULL,
    service_id uuid NOT NULL,
    duration_minutes integer CHECK (duration_minutes > 0),
    price_cents integer CHECK (price_cents >= 0),
    currency text CHECK (currency ~ '^[A-Z]{3}$'),
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, professional_id, service_id),
    CHECK ((price_cents IS NULL) = (currency IS NULL)),
    FOREIGN KEY (tenant_id, professional_id) REFERENCES public.professionals (tenant_id, id),
    FOREIGN KEY (tenant_id, service_id) REFERENCES public.services (tenant_id, id)
);

CREATE TABLE public.calendar_mappings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL,
    professional_id uuid NOT NULL,
    provider text NOT NULL CHECK (provider ~ '^[a-z][a-z0-9_-]*$'),
    external_calendar_id text NOT NULL CHECK (external_calendar_id <> '' AND external_calendar_id = btrim(external_calendar_id)),
    account_ref text NOT NULL CHECK (btrim(account_ref) <> ''),
    timezone text NOT NULL CHECK (public.cadastro_valid_timezone(timezone)),
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, id, professional_id),
    UNIQUE (provider, external_calendar_id),
    CHECK (provider <> 'google' OR lower(external_calendar_id) <> 'primary'),
    FOREIGN KEY (tenant_id, professional_id) REFERENCES public.professionals (tenant_id, id)
);
CREATE UNIQUE INDEX calendar_active_professional ON public.calendar_mappings (tenant_id, professional_id)
    WHERE status = 'active';
COMMENT ON TABLE public.calendar_mappings IS
    'Use the canonical provider calendar ID. Reactivate the original mapping UUID. Future ownership transfers require reconciliation of occupied intervals and explicit migration of historical references.';

CREATE TABLE public.availability_rules (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL,
    professional_id uuid NOT NULL,
    weekday smallint NOT NULL CHECK (weekday BETWEEN 1 AND 7),
    start_time time NOT NULL,
    end_time time NOT NULL,
    valid_from date,
    valid_until date,
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    UNIQUE (tenant_id, id),
    CHECK (start_time < end_time),
    CHECK (valid_from <= valid_until),
    FOREIGN KEY (tenant_id, professional_id) REFERENCES public.professionals (tenant_id, id)
);

CREATE TABLE public.leads (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL,
    channel_account_id uuid NOT NULL,
    phone_normalized text NOT NULL CHECK (phone_normalized ~ '^\+[1-9][0-9]{1,14}$'),
    name text,
    origin text,
    last_intent text,
    service_id uuid,
    professional_id uuid,
    status text NOT NULL DEFAULT 'new' CHECK (status IN
        ('new','in_service','scheduling','scheduled','without_booking','waitlist','human','closed')),
    last_interaction_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, id, channel_account_id),
    UNIQUE (tenant_id, channel_account_id, phone_normalized),
    FOREIGN KEY (tenant_id, channel_account_id) REFERENCES public.channel_accounts (tenant_id, id),
    FOREIGN KEY (tenant_id, professional_id) REFERENCES public.professionals (tenant_id, id),
    FOREIGN KEY (tenant_id, service_id) REFERENCES public.services (tenant_id, id)
);

CREATE FUNCTION nexus.touch_cadastro() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    NEW.updated_at := statement_timestamp();
    RETURN NEW;
END
$$;
DO $$
DECLARE
    relation_name text;
BEGIN
    FOREACH relation_name IN ARRAY ARRAY['tenants','tenant_settings','channel_accounts','professionals',
        'services','professional_services','calendar_mappings','availability_rules','leads']
    LOOP
        EXECUTE format('CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.%I
            FOR EACH ROW EXECUTE FUNCTION nexus.touch_cadastro()', relation_name);
    END LOOP;
END
$$;

CREATE FUNCTION nexus.reject_identity_change() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = TG_TABLE_NAME || ' identity is immutable';
END
$$;
CREATE TRIGGER channel_identity BEFORE UPDATE ON public.channel_accounts FOR EACH ROW
WHEN ((OLD.id, OLD.tenant_id, OLD.provider, OLD.instance_name)
    IS DISTINCT FROM (NEW.id, NEW.tenant_id, NEW.provider, NEW.instance_name))
EXECUTE FUNCTION nexus.reject_identity_change();

CREATE TRIGGER lead_identity BEFORE UPDATE ON public.leads FOR EACH ROW
WHEN ((OLD.id, OLD.tenant_id, OLD.channel_account_id, OLD.phone_normalized, OLD.created_at)
    IS DISTINCT FROM (NEW.id, NEW.tenant_id, NEW.channel_account_id, NEW.phone_normalized, NEW.created_at))
EXECUTE FUNCTION nexus.reject_identity_change();

CREATE TRIGGER calendar_identity BEFORE UPDATE ON public.calendar_mappings FOR EACH ROW
WHEN ((OLD.id, OLD.tenant_id, OLD.professional_id, OLD.provider, OLD.external_calendar_id)
    IS DISTINCT FROM (NEW.id, NEW.tenant_id, NEW.professional_id, NEW.provider, NEW.external_calendar_id))
EXECUTE FUNCTION nexus.reject_identity_change();
CREATE TRIGGER calendar_keep_mapping BEFORE DELETE ON public.calendar_mappings FOR EACH ROW
EXECUTE FUNCTION nexus.reject_identity_change();

CREATE TABLE nexus.lead_captures (
    LIKE public.leads,
    capture_origin_id uuid NOT NULL CHECK (capture_origin_id = channel_account_id),
    PRIMARY KEY (id),
    UNIQUE (tenant_id, channel_account_id, phone_normalized),
    FOREIGN KEY (tenant_id, id, channel_account_id) REFERENCES public.leads
        (tenant_id, id, channel_account_id) ON DELETE CASCADE
);
-- The reverse FK also protects against direct DELETE/TRUNCATE of the mirror.
ALTER TABLE public.leads ADD CONSTRAINT leads_require_capture FOREIGN KEY (id)
    REFERENCES nexus.lead_captures (id) DEFERRABLE INITIALLY DEFERRED;

CREATE FUNCTION nexus.verify_capture() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    IF (SELECT to_jsonb(l) FROM public.leads l WHERE l.id = NEW.id)
        IS DISTINCT FROM (to_jsonb(NEW) - 'capture_origin_id') THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'capture must match persisted lead';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER verify_capture BEFORE INSERT OR UPDATE ON nexus.lead_captures
    FOR EACH ROW EXECUTE FUNCTION nexus.verify_capture();
CREATE TRIGGER capture_identity BEFORE UPDATE ON nexus.lead_captures FOR EACH ROW
WHEN ((OLD.id, OLD.capture_origin_id) IS DISTINCT FROM (NEW.id, NEW.capture_origin_id))
EXECUTE FUNCTION nexus.reject_identity_change();

CREATE FUNCTION nexus.sync_capture() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
    INSERT INTO nexus.lead_captures
        (id,tenant_id,channel_account_id,phone_normalized,name,origin,last_intent,service_id,
         professional_id,status,last_interaction_at,created_at,updated_at,capture_origin_id)
    VALUES (NEW.id,NEW.tenant_id,NEW.channel_account_id,NEW.phone_normalized,NEW.name,NEW.origin,
        NEW.last_intent,NEW.service_id,NEW.professional_id,NEW.status,NEW.last_interaction_at,
        NEW.created_at,NEW.updated_at,NEW.channel_account_id)
    ON CONFLICT (id) DO UPDATE SET
        phone_normalized = EXCLUDED.phone_normalized, name = EXCLUDED.name, origin = EXCLUDED.origin,
        last_intent = EXCLUDED.last_intent, service_id = EXCLUDED.service_id,
        professional_id = EXCLUDED.professional_id, status = EXCLUDED.status,
        last_interaction_at = EXCLUDED.last_interaction_at, updated_at = EXCLUDED.updated_at;
    RETURN NULL;
END
$$;
-- PostgreSQL orders AFTER triggers by name. Sync before the reverse FK even
-- when the caller sets all deferrable constraints to IMMEDIATE.
CREATE TRIGGER "01_sync_capture" AFTER INSERT OR UPDATE ON public.leads
    FOR EACH ROW EXECUTE FUNCTION nexus.sync_capture();

-- One receipt survives erasure. Only its digest and account scope are retained.
CREATE TABLE public.inbound_event_receipts (
    tenant_id uuid NOT NULL,
    channel_account_id uuid NOT NULL,
    event_digest bytea NOT NULL CHECK (octet_length(event_digest) = 32),
    lead_id uuid,
    message_recorded boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    PRIMARY KEY (tenant_id, channel_account_id, event_digest),
    FOREIGN KEY (tenant_id, channel_account_id) REFERENCES public.channel_accounts (tenant_id, id),
    FOREIGN KEY (tenant_id, lead_id, channel_account_id) REFERENCES public.leads
        (tenant_id, id, channel_account_id) ON DELETE SET NULL (lead_id)
);
CREATE INDEX inbound_receipts_lead ON public.inbound_event_receipts (lead_id) WHERE lead_id IS NOT NULL;

CREATE FUNCTION public.inbound_event_seen(p_tenant uuid, p_channel uuid, p_event text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
    SELECT EXISTS (SELECT FROM public.inbound_event_receipts WHERE tenant_id = p_tenant
        AND channel_account_id = p_channel AND event_digest = sha256(convert_to(p_event, 'UTF8')))
$$;

-- The service resolves these IDs from the authenticated channel before calling.
CREATE FUNCTION public.capture_lead(p_tenant uuid, p_channel uuid, p_event text, p_phone text,
                                    p_name text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    digest_key bytea := sha256(convert_to(p_event, 'UTF8'));
    captured_id uuid;
BEGIN
    IF p_event IS NULL OR btrim(p_event) = '' THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'external message id required';
    END IF;
    INSERT INTO public.inbound_event_receipts (tenant_id, channel_account_id, event_digest)
        VALUES (p_tenant, p_channel, digest_key) ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN
        SELECT lead_id INTO captured_id FROM public.inbound_event_receipts
            WHERE tenant_id = p_tenant AND channel_account_id = p_channel AND event_digest = digest_key;
        RETURN captured_id;
    END IF;
    PERFORM 1 FROM public.channel_accounts c JOIN public.tenants t ON t.id = c.tenant_id
        WHERE c.id = p_channel AND t.id = p_tenant AND c.status = 'active' AND t.status = 'active'
        FOR SHARE OF c,t;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'active tenant and channel required';
    END IF;
    INSERT INTO public.leads AS l (tenant_id, channel_account_id, phone_normalized, name)
        VALUES (p_tenant, p_channel, p_phone, p_name)
        ON CONFLICT (tenant_id, channel_account_id, phone_normalized) DO UPDATE
        SET name = coalesce(EXCLUDED.name, l.name),
            last_interaction_at = greatest(l.last_interaction_at, EXCLUDED.last_interaction_at)
        RETURNING id INTO captured_id;
    UPDATE public.inbound_event_receipts SET lead_id = captured_id
        WHERE tenant_id = p_tenant AND channel_account_id = p_channel AND event_digest = digest_key;
    RETURN captured_id;
END
$$;

REVOKE ALL ON ALL TABLES IN SCHEMA nexus FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA nexus FROM PUBLIC;
REVOKE ALL ON public.inbound_event_receipts FROM PUBLIC;
REVOKE ALL ON FUNCTION public.capture_lead(uuid,uuid,text,text,text),
    public.inbound_event_seen(uuid,uuid,text) FROM PUBLIC;
