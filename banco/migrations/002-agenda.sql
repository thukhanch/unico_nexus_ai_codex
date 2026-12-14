-- G2: intentions and receipts only. The domain authorizes each command.
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;

CREATE TABLE public.appointments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id),
    lead_id uuid,
    service_id uuid NOT NULL,
    phone_normalized text,
    attendee_name text,
    idempotency_key text NOT NULL CHECK (btrim(idempotency_key) <> ''),
    requested_criteria jsonb NOT NULL DEFAULT '{}',
    offered_slots jsonb NOT NULL DEFAULT '[]',
    offer_expires_at timestamptz,
    status text NOT NULL DEFAULT 'requested' CHECK (status IN
        ('requested','creating','pending_error','confirmed','reminded','cancelled','rescheduled')),
    confirmation_status text NOT NULL DEFAULT 'pending' CHECK (confirmation_status IN
        ('pending','confirmed_by_client','not_confirmed','cancel_requested')),
    revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((lead_id IS NULL) = (phone_normalized IS NULL)),
    UNIQUE (tenant_id,id),
    UNIQUE (tenant_id,idempotency_key),
    FOREIGN KEY (tenant_id,lead_id) REFERENCES public.leads(tenant_id,id),
    FOREIGN KEY (tenant_id,service_id) REFERENCES public.services(tenant_id,id)
);

-- Snapshot of the originating contact, shared across channel accounts.
CREATE FUNCTION public.agenda_appointment_identity() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        SELECT phone_normalized INTO STRICT NEW.phone_normalized
        FROM public.leads WHERE tenant_id = NEW.tenant_id AND id = NEW.lead_id;
    ELSIF pg_trigger_depth() > 1 AND NEW.lead_id IS NULL AND NEW.phone_normalized IS NULL
        AND NEW.status IN ('requested','cancelled') THEN
        NEW.updated_at := clock_timestamp();
        RETURN NEW;
    ELSIF (NEW.id, NEW.tenant_id, NEW.lead_id, NEW.phone_normalized, NEW.service_id, NEW.idempotency_key)
       IS DISTINCT FROM
          (OLD.id, OLD.tenant_id, OLD.lead_id, OLD.phone_normalized, OLD.service_id, OLD.idempotency_key) THEN
        RAISE EXCEPTION 'immutable appointment identity' USING ERRCODE = '23514';
    END IF;
    NEW.updated_at := clock_timestamp();
    RETURN NEW;
END $$;

CREATE TRIGGER agenda_appointment_identity BEFORE INSERT OR UPDATE ON public.appointments
FOR EACH ROW EXECUTE FUNCTION public.agenda_appointment_identity();

CREATE TABLE public.calendar_blocks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id),
    revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
    status text NOT NULL DEFAULT 'requested' CHECK (status IN
        ('requested','creating','pending_error','confirmed','cancelled')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tenant_id,id)
);

-- Status and revision are projections of reconciled operations.
CREATE FUNCTION public.agenda_guard_projection() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.status <> 'requested' OR NEW.revision <> 1 THEN
            RAISE EXCEPTION 'new subject must start requested at revision one' USING ERRCODE = '23514';
        END IF;
    ELSIF pg_trigger_depth() = 1 AND
          (NEW.status,NEW.revision) IS DISTINCT FROM (OLD.status,OLD.revision) THEN
        RAISE EXCEPTION 'change status or revision via agenda_operations' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER agenda_guard_projection BEFORE INSERT OR UPDATE ON public.appointments
FOR EACH ROW EXECUTE FUNCTION public.agenda_guard_projection();
CREATE TRIGGER agenda_guard_projection BEFORE INSERT OR UPDATE ON public.calendar_blocks
FOR EACH ROW EXECUTE FUNCTION public.agenda_guard_projection();

-- id is the stable operation key supplied before dispatch. An appointment or
-- a block retains its UUID through moves. The prior applied operation keeps
-- its interval until both sides of a move have been reconciled.
CREATE TABLE public.agenda_operations (
    id uuid PRIMARY KEY,
    tenant_id uuid NOT NULL REFERENCES public.tenants(id),
    appointment_id uuid,
    block_id uuid,
    subject_key text GENERATED ALWAYS AS
        (coalesce('a' || appointment_id::text, 'b' || block_id::text)) STORED,
    action text NOT NULL CHECK (action IN ('create','move','cancel')),
    expected_revision integer NOT NULL CHECK (expected_revision > 0),
    previous_operation_id uuid,
    previous_status text NOT NULL,
    calendar_mapping_id uuid,
    starts_at timestamptz,
    ends_at timestamptz,
    display_timezone text,
    selected_slot_token text,
    attempt_id uuid NOT NULL,
    lease_until timestamptz NOT NULL,
    state text NOT NULL DEFAULT 'pending' CHECK (state IN
        ('pending','uncertain','applied','failed','retired')),
    external_event_id text CHECK (btrim(external_event_id) <> ''),
    -- Lowercase hex is a subset of Google's base32hex alphabet. The adapter
    -- looks up (calendar_mapping_id,planned_event_id) before any dispatch
    -- and again after timeout. For cancellation, follow previous_operation_id.
    planned_event_id text GENERATED ALWAYS AS
        (CASE WHEN action <> 'cancel' THEN replace(id::text,'-','') END) STORED,
    event_receipt jsonb,
    release_receipt jsonb,
    prior_receipt jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tenant_id,id),
    FOREIGN KEY (tenant_id,appointment_id) REFERENCES public.appointments(tenant_id,id),
    FOREIGN KEY (tenant_id,block_id) REFERENCES public.calendar_blocks(tenant_id,id),
    FOREIGN KEY (tenant_id,previous_operation_id) REFERENCES public.agenda_operations(tenant_id,id),
    FOREIGN KEY (tenant_id,calendar_mapping_id) REFERENCES public.calendar_mappings(tenant_id,id),
    CHECK (num_nonnulls(appointment_id,block_id) = 1),
    CHECK (CASE WHEN action = 'cancel' THEN
        num_nonnulls(calendar_mapping_id,starts_at,ends_at) = 0
    ELSE
        num_nonnulls(calendar_mapping_id,starts_at,ends_at) = 3
        AND isfinite(starts_at) AND isfinite(ends_at) AND starts_at < ends_at
        AND (appointment_id IS NULL OR nullif(btrim(selected_slot_token),'') IS NOT NULL)
    END),
    CHECK ((external_event_id IS NULL) = (event_receipt IS NULL)),
    CHECK (state <> 'applied' OR
        ((action = 'cancel' OR external_event_id IS NOT NULL)
         AND (action = 'create' OR release_receipt IS NOT NULL))),
    CHECK (state <> 'failed' OR release_receipt IS NOT NULL),
    CONSTRAINT agenda_no_overlap EXCLUDE USING gist
        (tenant_id WITH =, calendar_mapping_id WITH =, subject_key WITH <>,
         tstzrange(starts_at,ends_at,'[)') WITH &&)
        WHERE (action <> 'cancel' AND state IN ('pending','uncertain','applied'))
);

CREATE UNIQUE INDEX agenda_one_pending ON public.agenda_operations (tenant_id,subject_key)
WHERE state IN ('pending','uncertain');
CREATE UNIQUE INDEX agenda_one_current ON public.agenda_operations (tenant_id,subject_key)
WHERE action <> 'cancel' AND state = 'applied';
CREATE UNIQUE INDEX agenda_external_event ON public.agenda_operations (tenant_id,calendar_mapping_id,external_event_id)
WHERE state IN ('pending','uncertain','applied') AND external_event_id IS NOT NULL;
CREATE INDEX agenda_by_phone ON public.appointments (tenant_id,phone_normalized,id);
CREATE INDEX agenda_quota_occupations ON public.agenda_operations (tenant_id,appointment_id,starts_at)
WHERE appointment_id IS NOT NULL AND action <> 'cancel' AND state IN ('pending','uncertain','applied');

-- INSERT with the same id and intent is a replay (zero new rows); SELECT by
-- (tenant_id,id) returns its original result. Attempt and lease are not identity.
CREATE FUNCTION public.agenda_admit() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
    v_revision integer;
    v_status text;
    v_phone text;
    v_service uuid;
    v_minutes integer;
    v_prior uuid;
    v_replay public.agenda_operations%ROWTYPE;
BEGIN
    IF NEW.appointment_id IS NOT NULL THEN
        SELECT revision,status,phone_normalized,service_id INTO STRICT v_revision,v_status,v_phone,v_service
        FROM public.appointments WHERE (tenant_id,id) = (NEW.tenant_id,NEW.appointment_id)
        FOR UPDATE;
    ELSE
        SELECT revision,status INTO STRICT v_revision,v_status
        FROM public.calendar_blocks WHERE (tenant_id,id) = (NEW.tenant_id,NEW.block_id)
        FOR UPDATE;
    END IF;

    SELECT * INTO v_replay FROM public.agenda_operations WHERE id = NEW.id;
    IF FOUND THEN
        IF (v_replay.tenant_id,v_replay.appointment_id,v_replay.block_id,v_replay.action,
            v_replay.expected_revision,v_replay.calendar_mapping_id,v_replay.starts_at,
            v_replay.ends_at,v_replay.selected_slot_token)
           IS NOT DISTINCT FROM
           (NEW.tenant_id,NEW.appointment_id,NEW.block_id,NEW.action,NEW.expected_revision,
            NEW.calendar_mapping_id,NEW.starts_at,NEW.ends_at,NEW.selected_slot_token) THEN
            RETURN NULL;
        END IF;
        RAISE EXCEPTION 'operation key reused with a different intent' USING ERRCODE = '23505';
    END IF;
    IF (NEW.appointment_id IS NOT NULL AND v_phone IS NULL) OR NEW.state <> 'pending' OR NEW.expected_revision <> v_revision OR
       NEW.lease_until <= clock_timestamp() OR
       num_nonnulls(NEW.external_event_id,NEW.event_receipt,NEW.release_receipt,NEW.prior_receipt) > 0 THEN
        RAISE EXCEPTION 'invalid operation admission' USING ERRCODE = '23514';
    END IF;

    SELECT id INTO v_prior FROM public.agenda_operations
    WHERE tenant_id = NEW.tenant_id
      AND subject_key = coalesce('a' || NEW.appointment_id::text, 'b' || NEW.block_id::text)
      AND action <> 'cancel' AND state = 'applied';
    IF (NEW.action = 'create' AND (v_prior IS NOT NULL OR v_status <> 'requested'))
        OR (NEW.action <> 'create' AND v_prior IS NULL) THEN
        RAISE EXCEPTION 'operation incompatible with current booking' USING ERRCODE = '23514';
    END IF;
    NEW.previous_operation_id := v_prior;
    NEW.previous_status := v_status;
    IF NEW.action <> 'cancel' THEN
        SELECT m.timezone INTO STRICT NEW.display_timezone FROM public.calendar_mappings m
        WHERE (m.tenant_id,m.id) = (NEW.tenant_id,NEW.calendar_mapping_id) AND m.status = 'active'
        FOR SHARE;
        IF NEW.appointment_id IS NOT NULL THEN
            SELECT coalesce(ps.duration_minutes,s.duration_minutes) INTO v_minutes
            FROM public.calendar_mappings m
            JOIN public.professionals p ON (p.tenant_id,p.id) = (m.tenant_id,m.professional_id)
            JOIN public.professional_services ps ON (ps.tenant_id,ps.professional_id) = (p.tenant_id,p.id)
            JOIN public.services s ON (s.tenant_id,s.id) = (ps.tenant_id,ps.service_id)
            WHERE (m.tenant_id,m.id) = (NEW.tenant_id,NEW.calendar_mapping_id) AND s.id = v_service
              AND p.status = 'active' AND ps.status = 'active' AND s.status = 'active'
            FOR SHARE OF p,ps,s;
            IF v_minutes IS NULL OR NEW.ends_at - NEW.starts_at <> make_interval(mins => v_minutes) THEN
                RAISE EXCEPTION 'inactive service assignment or invalid duration' USING ERRCODE = '23514';
            END IF;
        END IF;
    END IF;

    IF NEW.appointment_id IS NOT NULL AND NEW.action <> 'cancel' THEN
        -- A fresh statement snapshot after waiting sees the winner's commit.
        -- Advisory locks leave no phone or auxiliary row behind. Hash collisions
        -- serialize unrelated admissions briefly; counts still use the full key.
        IF current_setting('transaction_isolation') NOT IN ('read committed','read uncommitted') THEN
            RAISE EXCEPTION 'admission requires READ COMMITTED' USING ERRCODE = '0A000';
        END IF;
        PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tenant_id::text || ':' || v_phone, 2481));
        IF (SELECT count(DISTINCT a.id) FROM public.appointments a
            JOIN public.agenda_operations o ON (o.tenant_id,o.appointment_id) = (a.tenant_id,a.id)
            WHERE a.tenant_id = NEW.tenant_id AND a.phone_normalized = v_phone
              AND a.id <> NEW.appointment_id AND o.starts_at > clock_timestamp()
              AND o.action <> 'cancel' AND o.state IN ('pending','uncertain','applied')) >= 2 THEN
            RAISE EXCEPTION 'two future appointments per phone' USING ERRCODE = '23514',
                CONSTRAINT = 'agenda_phone_quota';
        END IF;
    END IF;
    IF NEW.action <> 'cancel' AND NEW.starts_at <= clock_timestamp() THEN
        RAISE EXCEPTION 'future interval required' USING ERRCODE = '23514';
    END IF;
    NEW.created_at := clock_timestamp();
    IF NEW.action = 'create' THEN
        UPDATE public.appointments SET status = 'creating' WHERE id = NEW.appointment_id;
        UPDATE public.calendar_blocks SET status = 'creating', updated_at = now() WHERE id = NEW.block_id;
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER agenda_admit BEFORE INSERT ON public.agenda_operations
FOR EACH ROW EXECUTE FUNCTION public.agenda_admit();

-- The trusted adapter attests one observation in the context of THIS
-- command. Absence identifies the exact lookup; presence also names the
-- observed interval. A receipt from a different attempt to move/cancel
-- the same event cannot release it. The DB does not authenticate Google.
CREATE FUNCTION public.agenda_receipt_matches(r jsonb, command public.agenda_operations,
    target public.agenda_operations, outcome text)
RETURNS boolean LANGUAGE sql VOLATILE SET search_path = pg_catalog AS $$
    SELECT coalesce(jsonb_typeof(r) = 'object'
        AND nullif(btrim(r->>'receipt_ref'),'') IS NOT NULL
        AND r->>'operation_id' = command.id::text
        AND r->>'calendar_mapping_id' = target.calendar_mapping_id::text
        AND r->>'event_id' = target.planned_event_id
        AND r->>'outcome' = outcome
        AND (r->>'observed_at')::timestamptz BETWEEN command.created_at AND clock_timestamp()
        AND (outcome = 'absent' OR
            ((r->>'starts_at')::timestamptz = target.starts_at
             AND (r->>'ends_at')::timestamptz = target.ends_at)), false)
$$;

-- An uncertain operation keeps its interval even after the lease expires.
-- failed requires evidence of absence/compensation (for a cancel, evidence
-- the original event remains). A completed move requires both receipts.
CREATE FUNCTION public.agenda_reconcile() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
    v_status text;
    v_bump integer := 0;
    v_target public.agenda_operations%ROWTYPE;
    v_outcome text;
    v_last_observation timestamptz;
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'reconcile before release; retain operation identity' USING ERRCODE = '23514';
    END IF;
    IF (NEW.id,NEW.tenant_id,NEW.appointment_id,NEW.block_id,NEW.action,NEW.expected_revision,
        NEW.previous_operation_id,NEW.previous_status,NEW.calendar_mapping_id,NEW.starts_at,NEW.ends_at,
        NEW.display_timezone,NEW.selected_slot_token,NEW.attempt_id,NEW.lease_until,NEW.created_at)
       IS DISTINCT FROM
       (OLD.id,OLD.tenant_id,OLD.appointment_id,OLD.block_id,OLD.action,OLD.expected_revision,
        OLD.previous_operation_id,OLD.previous_status,OLD.calendar_mapping_id,OLD.starts_at,OLD.ends_at,
        OLD.display_timezone,OLD.selected_slot_token,OLD.attempt_id,OLD.lease_until,OLD.created_at) THEN
        RAISE EXCEPTION 'immutable agenda intent' USING ERRCODE = '23514';
    END IF;
    IF (OLD.external_event_id IS NOT NULL AND NEW.external_event_id IS DISTINCT FROM OLD.external_event_id) OR
       (OLD.event_receipt IS NOT NULL AND NEW.event_receipt IS DISTINCT FROM OLD.event_receipt) THEN
        RAISE EXCEPTION 'external evidence already recorded' USING ERRCODE = '23514';
    END IF;
    IF OLD.state = 'applied' AND NEW.state = 'retired' AND pg_trigger_depth() > 1 THEN
        NEW.updated_at := clock_timestamp();
        RETURN NEW;
    END IF;
    IF OLD.state NOT IN ('pending','uncertain') OR NEW.state NOT IN ('uncertain','applied','failed') THEN
        RAISE EXCEPTION 'invalid agenda transition' USING ERRCODE = '23514';
    END IF;
    -- Updated observations must advance past every already accepted result;
    -- otherwise a late response could undo a newer reconciliation.
    v_last_observation := greatest((OLD.event_receipt->>'observed_at')::timestamptz,
        (OLD.prior_receipt->>'observed_at')::timestamptz, (OLD.release_receipt->>'observed_at')::timestamptz);
    IF (NEW.state = 'uncertain' AND ((OLD.prior_receipt IS NOT NULL AND NEW.prior_receipt IS NULL)
        OR (OLD.release_receipt IS NOT NULL AND NEW.release_receipt IS NULL))) OR EXISTS (
        SELECT FROM (VALUES (NEW.event_receipt, OLD.event_receipt),
            (NEW.prior_receipt, OLD.prior_receipt), (NEW.release_receipt, OLD.release_receipt)) AS r(fresh,prior)
        WHERE r.fresh IS DISTINCT FROM r.prior
          AND (r.fresh->>'observed_at')::timestamptz <= v_last_observation) THEN
        RAISE EXCEPTION 'stale or missing observation' USING ERRCODE = '23514';
    END IF;
    IF NEW.event_receipt IS NOT NULL AND (NEW.action = 'cancel'
        OR NEW.external_event_id IS DISTINCT FROM OLD.planned_event_id
        OR NOT public.agenda_receipt_matches(NEW.event_receipt,OLD,OLD,'present')) THEN
        RAISE EXCEPTION 'event receipt mismatches intent' USING ERRCODE = '23514';
    END IF;
    IF NEW.action = 'move' AND NEW.state = 'failed' AND NEW.prior_receipt IS NULL THEN
        RAISE EXCEPTION 'failed move requires evidence that prior event survives' USING ERRCODE = '23514';
    END IF;
    IF NEW.prior_receipt IS NOT NULL THEN
        IF NEW.action <> 'move' OR NEW.state NOT IN ('uncertain','failed') THEN
            RAISE EXCEPTION 'unexpected prior observation' USING ERRCODE = '23514';
        END IF;
        SELECT * INTO STRICT v_target FROM public.agenda_operations WHERE id = OLD.previous_operation_id;
        v_outcome := NEW.prior_receipt->>'outcome';
        IF v_outcome NOT IN ('present','absent') OR
            NOT public.agenda_receipt_matches(NEW.prior_receipt,OLD,v_target,v_outcome) OR
            (NEW.state = 'failed' AND (v_outcome <> 'present' OR
                (NEW.prior_receipt->>'observed_at')::timestamptz <
                (NEW.release_receipt->>'observed_at')::timestamptz)) THEN
            RAISE EXCEPTION 'prior event not reconciled' USING ERRCODE = '23514';
        END IF;
    END IF;
    IF NEW.release_receipt IS NOT NULL THEN
        IF (NEW.state = 'applied' AND NEW.action IN ('move','cancel')) OR
           (NEW.state = 'failed' AND NEW.action = 'cancel') THEN
            SELECT * INTO STRICT v_target FROM public.agenda_operations WHERE id = OLD.previous_operation_id;
        ELSIF NEW.state = 'failed' OR (NEW.action = 'move' AND NEW.state = 'uncertain') THEN
            v_target := OLD;
        ELSE
            RAISE EXCEPTION 'unexpected release receipt' USING ERRCODE = '23514';
        END IF;
        v_outcome := CASE WHEN NEW.state = 'failed' AND NEW.action = 'cancel'
                          THEN 'present' ELSE 'absent' END;
        IF NOT public.agenda_receipt_matches(NEW.release_receipt,OLD,v_target,v_outcome) OR
            (NEW.release_receipt->>'observed_at')::timestamptz <
            (NEW.event_receipt->>'observed_at')::timestamptz THEN
            RAISE EXCEPTION 'release receipt mismatches intent' USING ERRCODE = '23514';
        END IF;
    END IF;
    IF NEW.state = 'applied' THEN
        UPDATE public.agenda_operations SET state = 'retired'
        WHERE tenant_id = NEW.tenant_id AND id = NEW.previous_operation_id AND state = 'applied';
        v_status := CASE WHEN NEW.action = 'cancel' THEN 'cancelled' ELSE 'confirmed' END;
        v_bump := CASE WHEN NEW.action = 'create' THEN 0 ELSE 1 END;
    ELSIF NEW.state = 'uncertain' THEN
        v_status := 'pending_error';
    ELSE
        v_status := OLD.previous_status;
    END IF;
    UPDATE public.appointments SET status = v_status, revision = revision + v_bump,
        confirmation_status = CASE WHEN NEW.action = 'move' AND NEW.state = 'applied'
            THEN 'pending' ELSE confirmation_status END
    WHERE (tenant_id,id) = (NEW.tenant_id,NEW.appointment_id);
    UPDATE public.calendar_blocks SET status = v_status, revision = revision + v_bump, updated_at = now()
    WHERE (tenant_id,id) = (NEW.tenant_id,NEW.block_id);
    NEW.updated_at := clock_timestamp();
    RETURN NEW;
END $$;

CREATE TRIGGER agenda_reconcile BEFORE UPDATE OR DELETE ON public.agenda_operations
FOR EACH ROW EXECUTE FUNCTION public.agenda_reconcile();

CREATE TABLE public.waitlist_entries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id),
    lead_id uuid NOT NULL,
    service_id uuid NOT NULL,
    professional_id uuid,
    preferences jsonb NOT NULL DEFAULT '{}',
    priority integer NOT NULL DEFAULT 0,
    status text NOT NULL DEFAULT 'active' CHECK (status IN
        ('active','offered','accepted','declined','expired','converted','cancelled')),
    offer_token uuid,
    calendar_mapping_id uuid,
    offered_start timestamptz,
    offered_end timestamptz,
    offer_expires_at timestamptz,
    last_response text,
    expires_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tenant_id,id),
    UNIQUE (tenant_id,offer_token),
    FOREIGN KEY (tenant_id,lead_id) REFERENCES public.leads(tenant_id,id),
    FOREIGN KEY (tenant_id,service_id) REFERENCES public.services(tenant_id,id),
    FOREIGN KEY (tenant_id,professional_id) REFERENCES public.professionals(tenant_id,id),
    FOREIGN KEY (tenant_id,calendar_mapping_id) REFERENCES public.calendar_mappings(tenant_id,id),
    FOREIGN KEY (tenant_id,calendar_mapping_id,professional_id)
        REFERENCES public.calendar_mappings(tenant_id,id,professional_id),
    CHECK (status NOT IN ('offered','accepted','converted') OR
        num_nonnulls(offer_token,calendar_mapping_id,offered_start,offered_end,offer_expires_at) = 5),
    CHECK (offered_start < offered_end),
    EXCLUDE USING gist (tenant_id WITH =, calendar_mapping_id WITH =,
        tstzrange(offered_start,offered_end,'[)') WITH &&) WHERE (status IN ('offered','accepted'))
);

-- A late answer cannot accept a replacement offer. Expiration uses DB time.
CREATE FUNCTION public.agenda_answer_offer(p_tenant uuid,p_id uuid,p_token uuid,p_accept boolean)
RETURNS boolean LANGUAGE sql STRICT VOLATILE SET search_path = pg_catalog, public AS $$
    WITH answered AS (
        UPDATE public.waitlist_entries
        SET status = CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END,
            last_response = CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END,
            updated_at = clock_timestamp()
        WHERE tenant_id = p_tenant AND id = p_id AND offer_token = p_token AND status = 'offered'
          AND offer_expires_at > clock_timestamp()
        RETURNING 1
    ) SELECT EXISTS (SELECT FROM answered)
$$;

-- Only an authorized deletion of the lead invokes this path. Active or
-- uncertain commitments keep their FK and abort the whole deletion. Preserve
-- the operation/receipt history using opaque correlation and selection keys.
CREATE FUNCTION public.agenda_forget_terminal_contact() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
    UPDATE public.appointments a
    SET lead_id = NULL, phone_normalized = NULL, attendee_name = NULL,
        requested_criteria = '{}', offered_slots = '[]', offer_expires_at = NULL
    WHERE (a.tenant_id,a.lead_id) = (OLD.tenant_id,OLD.id)
      AND a.status IN ('requested','cancelled')
      AND NOT EXISTS (SELECT FROM public.agenda_operations o
          WHERE (o.tenant_id,o.appointment_id) = (a.tenant_id,a.id)
            AND (o.state IN ('pending','uncertain') OR (o.state = 'applied' AND o.action <> 'cancel')));
    DELETE FROM public.waitlist_entries
    WHERE (tenant_id,lead_id) = (OLD.tenant_id,OLD.id)
      AND status IN ('declined','expired','converted','cancelled');
    RETURN OLD;
END $$;

REVOKE ALL ON FUNCTION public.agenda_forget_terminal_contact() FROM PUBLIC;
CREATE TRIGGER agenda_forget_terminal_contact BEFORE DELETE ON public.leads
FOR EACH ROW EXECUTE FUNCTION public.agenda_forget_terminal_contact();
