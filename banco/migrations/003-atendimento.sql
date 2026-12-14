CREATE TABLE public.conversations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL,
    lead_id uuid NOT NULL,
    channel_account_id uuid NOT NULL,
    status text NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'waiting_customer', 'human', 'blocked', 'closed')),
    mode text GENERATED ALWAYS AS (
        CASE WHEN status IN ('active', 'waiting_customer') THEN 'ai' ELSE status END
    ) STORED,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, id, channel_account_id),
    UNIQUE (tenant_id, id, lead_id),
    FOREIGN KEY (tenant_id, channel_account_id)
        REFERENCES public.channel_accounts (tenant_id, id),
    FOREIGN KEY (tenant_id, lead_id, channel_account_id)
        REFERENCES public.leads (tenant_id, id, channel_account_id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX conversations_one_open
    ON public.conversations (tenant_id, channel_account_id, lead_id)
    WHERE status <> 'closed';
CREATE INDEX conversations_lead_idx ON public.conversations (tenant_id, lead_id);

CREATE TABLE public.processing_batches (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL,
    conversation_id uuid NOT NULL,
    status text NOT NULL DEFAULT 'waiting'
        CHECK (status IN ('waiting', 'locked', 'processing', 'completed', 'failed')),
    process_after timestamptz NOT NULL,
    attempt_id uuid,
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    locked_at timestamptz,
    lock_expires_at timestamptz,
    decision_code text,
    completed_at timestamptz,
    error_code text,
    correlation_id uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, conversation_id, id),
    FOREIGN KEY (tenant_id, conversation_id)
        REFERENCES public.conversations (tenant_id, id) ON DELETE CASCADE,
    CHECK (
        (status IN ('locked', 'processing') AND attempt_id IS NOT NULL
            AND locked_at IS NOT NULL AND lock_expires_at > locked_at
            AND lock_expires_at IS NOT NULL AND attempts > 0)
        OR
        (status NOT IN ('locked', 'processing') AND locked_at IS NULL AND lock_expires_at IS NULL)
    ),
    CHECK ((status = 'completed') = (completed_at IS NOT NULL AND decision_code IS NOT NULL))
);

-- One pending buffer may accrue while the previous batch is owned.
CREATE UNIQUE INDEX processing_batches_one_waiting
    ON public.processing_batches (tenant_id, conversation_id) WHERE status = 'waiting';
CREATE UNIQUE INDEX processing_batches_one_owned
    ON public.processing_batches (tenant_id, conversation_id)
    WHERE status IN ('locked', 'processing');
CREATE INDEX processing_batches_due
    ON public.processing_batches (tenant_id, process_after, id) WHERE status = 'waiting';
CREATE INDEX processing_batches_expired
    ON public.processing_batches (tenant_id, lock_expires_at, id)
    WHERE status IN ('locked', 'processing');

-- Outbound message rows are the durable outbox, one row per actual delivery.
CREATE TABLE public.messages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL,
    conversation_id uuid,
    channel_account_id uuid NOT NULL,
    batch_id uuid,
    direction text NOT NULL CHECK (direction IN ('inbound', 'outbound')),
    origin text CHECK (origin IN ('agent', 'human', 'system')),
    recipient_kind text CHECK (recipient_kind IN ('contact', 'handoff_target', 'operational_target')),
    recipient_source_id text,
    purpose text,
    operation_id uuid,
    professional_id uuid,
    external_message_id text CHECK (btrim(external_message_id) <> ''),
    local_send_key text CHECK (length(local_send_key) > 0),
    parent_message_id uuid,
    fragment_index integer,
    fragment_count integer,
    message_type text NOT NULL CHECK (length(message_type) > 0),
    content text,
    media_reference text,
    event_hash bytea,
    from_me boolean NOT NULL DEFAULT false,
    occurred_at timestamptz NOT NULL DEFAULT now(),
    received_at timestamptz,
    status text NOT NULL,
    attempt_id uuid,
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    locked_at timestamptz,
    lock_expires_at timestamptz,
    accepted_at timestamptz,
    delivered_at timestamptz,
    provider_receipt text CHECK (length(provider_receipt) > 0),
    reconciliation_receipt text CHECK (length(reconciliation_receipt) > 0),
    invalidated_at timestamptz,
    error_code text,
    correlation_id uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, id, direction),
    UNIQUE (tenant_id, id, channel_account_id),
    UNIQUE (tenant_id, channel_account_id, external_message_id),
    UNIQUE (tenant_id, channel_account_id, local_send_key),
    UNIQUE (tenant_id, parent_message_id, fragment_index),
    FOREIGN KEY (tenant_id, channel_account_id)
        REFERENCES public.channel_accounts (tenant_id, id),
    FOREIGN KEY (tenant_id, conversation_id, channel_account_id)
        REFERENCES public.conversations (tenant_id, id, channel_account_id) ON DELETE CASCADE,
    CONSTRAINT messages_batch_fkey FOREIGN KEY (tenant_id, conversation_id, batch_id)
        REFERENCES public.processing_batches (tenant_id, conversation_id, id),
    FOREIGN KEY (tenant_id, professional_id)
        REFERENCES public.professionals (tenant_id, id),
    FOREIGN KEY (tenant_id, parent_message_id, channel_account_id)
        REFERENCES public.messages (tenant_id, id, channel_account_id) ON DELETE CASCADE,
    CHECK (batch_id IS NULL OR conversation_id IS NOT NULL),
    CHECK (
        (direction = 'inbound' AND conversation_id IS NOT NULL AND NOT from_me
            AND external_message_id IS NOT NULL AND received_at IS NOT NULL
            AND local_send_key IS NULL AND recipient_kind IS NULL AND attempt_id IS NULL
            AND status IN ('received', 'ignored', 'rejected', 'unsupported', 'batched',
                'processing', 'processed', 'failed', 'pending_external'))
        OR
        (direction = 'outbound' AND local_send_key IS NOT NULL AND origin IS NOT NULL
            AND recipient_kind IS NOT NULL AND NULLIF(recipient_source_id, '') IS NOT NULL
            AND NULLIF(purpose, '') IS NOT NULL
            AND (conversation_id IS NOT NULL OR recipient_kind = 'operational_target')
            AND (recipient_kind <> 'operational_target'
                OR (professional_id IS NOT NULL AND operation_id IS NOT NULL))
            AND status IN ('pending', 'sending', 'sent', 'delivered', 'failed',
                'pending_external', 'cancelled'))
    ),
    CHECK (
        (parent_message_id IS NULL AND fragment_index IS NULL AND fragment_count IS NULL)
        OR
        (direction = 'outbound' AND parent_message_id IS NOT NULL AND parent_message_id <> id
            AND fragment_index IS NOT NULL AND fragment_count IS NOT NULL
            AND fragment_count > 1 AND fragment_index BETWEEN 1 AND fragment_count)
    ),
    CHECK (
        (status = 'sending' AND attempt_id IS NOT NULL AND attempts > 0
            AND locked_at IS NOT NULL AND lock_expires_at IS NOT NULL AND lock_expires_at > locked_at)
        OR (status <> 'sending' AND locked_at IS NULL AND lock_expires_at IS NULL)
    ),
    CHECK ((status IN ('sent', 'delivered')) = (accepted_at IS NOT NULL)),
    CHECK (accepted_at IS NULL OR provider_receipt IS NOT NULL OR external_message_id IS NOT NULL),
    CHECK ((status = 'delivered') = (delivered_at IS NOT NULL)),
    CHECK (delivered_at IS NULL OR delivered_at >= accepted_at),
    CHECK (invalidated_at IS NULL OR (direction = 'outbound' AND status <> 'pending'))
);

CREATE INDEX messages_timeline ON public.messages (tenant_id, conversation_id, occurred_at, id);
CREATE INDEX messages_by_batch ON public.messages (tenant_id, conversation_id, batch_id);
CREATE INDEX messages_outbox ON public.messages (tenant_id, created_at, id)
    WHERE direction = 'outbound' AND status = 'pending';
CREATE INDEX messages_outbox_expired ON public.messages (tenant_id, lock_expires_at, id)
    WHERE direction = 'outbound' AND status = 'sending';

-- Only inbound messages are batch members. Outbound rows reference the
-- completed batch that produced them.
CREATE FUNCTION public.guard_batch_membership() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_status text;
BEGIN
    IF NEW.direction <> 'inbound' THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' AND OLD.batch_id IS NOT NULL THEN
        IF (OLD.tenant_id, OLD.conversation_id, OLD.batch_id) IS DISTINCT FROM
            (NEW.tenant_id, NEW.conversation_id, NEW.batch_id) THEN
            RAISE check_violation USING MESSAGE = 'Inbound batch membership is immutable';
        END IF;
        RETURN NEW;
    END IF;

    IF NEW.batch_id IS NULL THEN
        RETURN NEW;
    END IF;

    IF NEW.status IS DISTINCT FROM 'batched' THEN
        RAISE check_violation USING MESSAGE = 'New batch members must start batched';
    END IF;

    -- The write holds the batch row lock through commit. A claimant using
    -- an older repeatable-read snapshot gets a serialization failure.
    UPDATE public.processing_batches
    SET updated_at = clock_timestamp()
    WHERE tenant_id = NEW.tenant_id AND conversation_id = NEW.conversation_id AND id = NEW.batch_id
    RETURNING status INTO v_status;
    IF NOT FOUND THEN
        RAISE foreign_key_violation USING
            MESSAGE = 'Inbound batch must belong to the same tenant and conversation',
            CONSTRAINT = 'messages_batch_fkey';
    END IF;
    IF v_status <> 'waiting' THEN
        RAISE check_violation USING MESSAGE = 'Only waiting batches can accept inbound messages';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER messages_guard_batch_membership
    BEFORE INSERT OR UPDATE OF tenant_id, conversation_id, batch_id
    ON public.messages FOR EACH ROW EXECUTE FUNCTION public.guard_batch_membership();

CREATE FUNCTION public.record_inbound_event() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    INSERT INTO public.inbound_event_receipts AS receipt
        (tenant_id, channel_account_id, event_digest, lead_id, message_recorded)
    SELECT NEW.tenant_id, NEW.channel_account_id,
        sha256(convert_to(NEW.external_message_id, 'UTF8')), conversation.lead_id, true
    FROM public.conversations AS conversation
    WHERE conversation.tenant_id = NEW.tenant_id AND conversation.id = NEW.conversation_id
    ON CONFLICT (tenant_id, channel_account_id, event_digest) DO UPDATE
        SET message_recorded = true
        WHERE NOT receipt.message_recorded AND receipt.lead_id = excluded.lead_id;
    IF NOT FOUND THEN
        RAISE unique_violation USING
            MESSAGE = 'Inbound event already recorded',
            CONSTRAINT = 'inbound_event_receipts_event_key';
    END IF;
    RETURN NEW;
END;
$$;

-- Call capture_lead and insert the message in the same transaction. It reserves
-- the receipt. The trigger consumes it once and also rejects replay after erasure.
CREATE TRIGGER messages_record_inbound_event
    AFTER INSERT ON public.messages FOR EACH ROW
    WHEN (NEW.direction = 'inbound')
    EXECUTE FUNCTION public.record_inbound_event();

CREATE FUNCTION public.protect_inbound_event_identity() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF (OLD.direction = 'inbound' OR NEW.direction = 'inbound')
        AND (OLD.direction, OLD.tenant_id, OLD.channel_account_id, OLD.external_message_id)
            IS DISTINCT FROM
            (NEW.direction, NEW.tenant_id, NEW.channel_account_id, NEW.external_message_id) THEN
        RAISE check_violation USING MESSAGE = 'Inbound message identity is immutable';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER messages_protect_inbound_event_identity
    BEFORE UPDATE OF direction, tenant_id, channel_account_id, external_message_id
    ON public.messages FOR EACH ROW EXECUTE FUNCTION public.protect_inbound_event_identity();

CREATE TABLE public.handoffs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL,
    conversation_id uuid NOT NULL,
    lead_id uuid NOT NULL,
    status text NOT NULL DEFAULT 'requested'
        CHECK (status IN ('requested', 'assigned', 'in_service', 'closed', 'expired')),
    reason_code text NOT NULL CHECK (length(reason_code) > 0),
    summary text,
    operator_id uuid,
    requested_at timestamptz NOT NULL DEFAULT now(),
    assigned_at timestamptz,
    closed_at timestamptz,
    closed_by uuid,
    correlation_id uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, conversation_id, lead_id)
        REFERENCES public.conversations (tenant_id, id, lead_id) ON DELETE CASCADE,
    CHECK (status NOT IN ('assigned', 'in_service') OR (operator_id IS NOT NULL AND assigned_at IS NOT NULL)),
    CHECK (status <> 'closed' OR (closed_at IS NOT NULL AND closed_by IS NOT NULL))
);
CREATE UNIQUE INDEX handoffs_one_open ON public.handoffs (tenant_id, conversation_id)
    WHERE status IN ('requested', 'assigned', 'in_service');
CREATE INDEX handoffs_conversation_idx ON public.handoffs (tenant_id, conversation_id);

CREATE TABLE public.consent_records (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL,
    lead_id uuid NOT NULL,
    purpose text NOT NULL CHECK (length(purpose) > 0),
    status text NOT NULL CHECK (status IN ('pending', 'granted', 'revoked')),
    origin text NOT NULL CHECK (length(origin) > 0),
    text_version text NOT NULL CHECK (length(text_version) > 0),
    evidence_id uuid,
    granted_at timestamptz,
    revoked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, lead_id, purpose, evidence_id),
    FOREIGN KEY (tenant_id, lead_id) REFERENCES public.leads (tenant_id, id) ON DELETE CASCADE,
    CHECK ((status = 'granted') = (granted_at IS NOT NULL)),
    CHECK ((status = 'revoked') = (revoked_at IS NOT NULL)),
    CHECK (status = 'pending' OR evidence_id IS NOT NULL)
);
CREATE INDEX consent_records_history
    ON public.consent_records (tenant_id, lead_id, purpose, created_at DESC, id DESC);

CREATE TABLE public.reminders (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL,
    appointment_id uuid NOT NULL,
    appointment_revision integer NOT NULL CHECK (appointment_revision > 0),
    reminder_type text NOT NULL
        CHECK (reminder_type IN ('booking_confirmation', 'day_before', 'same_day')),
    scheduled_at timestamptz NOT NULL,
    status text NOT NULL DEFAULT 'scheduled'
        CHECK (status IN ('scheduled', 'sending', 'sent', 'delivered', 'responded', 'failed', 'cancelled')),
    outbound_message_id uuid,
    outbound_direction text NOT NULL DEFAULT 'outbound' CHECK (outbound_direction = 'outbound'),
    response_code text,
    responded_at timestamptz,
    error_code text,
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    correlation_id uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, appointment_id, appointment_revision, reminder_type),
    UNIQUE (tenant_id, outbound_message_id),
    FOREIGN KEY (tenant_id, appointment_id)
        REFERENCES public.appointments (tenant_id, id),
    FOREIGN KEY (tenant_id, outbound_message_id, outbound_direction)
        REFERENCES public.messages (tenant_id, id, direction) ON DELETE SET NULL (outbound_message_id),
    CHECK ((status = 'responded') = (responded_at IS NOT NULL AND response_code IS NOT NULL))
);
CREATE INDEX reminders_due ON public.reminders (tenant_id, scheduled_at, id)
    WHERE status = 'scheduled';

-- The subject is polymorphic and opaque so personal records can be removed.
CREATE TABLE public.audit_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants (id),
    event_type text NOT NULL CHECK (length(event_type) > 0),
    entity_type text NOT NULL CHECK (length(entity_type) > 0),
    entity_id uuid NOT NULL,
    component text NOT NULL CHECK (length(component) > 0),
    actor_id uuid,
    result_code text NOT NULL CHECK (length(result_code) > 0),
    error_code text,
    correlation_id uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id)
);
CREATE INDEX audit_events_correlation ON public.audit_events (tenant_id, correlation_id, created_at);
CREATE INDEX audit_events_entity ON public.audit_events (tenant_id, entity_type, entity_id, created_at);

CREATE FUNCTION public.claim_processing_batch(
    p_tenant_id uuid, p_batch_id uuid, p_lease interval
) RETURNS uuid
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_conversation_id uuid;
    v_now timestamptz;
    v_attempt_id uuid := gen_random_uuid();
BEGIN
    IF p_lease IS NULL OR p_lease <= interval '0' THEN
        RAISE invalid_parameter_value USING MESSAGE = 'A positive processing lease is required';
    END IF;

    -- Batch acquisition, completion and handoff serialize on the same conversation.
    SELECT conversation.id INTO v_conversation_id
    FROM public.conversations AS conversation
    JOIN public.processing_batches AS batch
        ON (batch.tenant_id, batch.conversation_id) = (conversation.tenant_id, conversation.id)
    WHERE batch.tenant_id = p_tenant_id AND batch.id = p_batch_id AND conversation.mode = 'ai'
    FOR NO KEY UPDATE OF conversation;
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    -- Wait for any in-progress admission before starting the lease.
    PERFORM 1 FROM public.processing_batches
    WHERE tenant_id = p_tenant_id AND conversation_id = v_conversation_id AND id = p_batch_id
    FOR NO KEY UPDATE;
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    v_now := clock_timestamp();
    UPDATE public.processing_batches AS batch
    SET status = 'processing', attempt_id = v_attempt_id, attempts = attempts + 1,
        locked_at = v_now, lock_expires_at = v_now + p_lease, updated_at = v_now,
        error_code = NULL
    WHERE batch.tenant_id = p_tenant_id AND batch.id = p_batch_id
        AND (
            (batch.status = 'waiting' AND batch.process_after <= v_now)
            OR (batch.status IN ('locked', 'processing') AND batch.lock_expires_at <= v_now)
        )
        AND NOT EXISTS (
            SELECT FROM public.processing_batches AS other
            WHERE other.tenant_id = p_tenant_id AND other.conversation_id = v_conversation_id
                AND other.id <> p_batch_id AND other.status IN ('locked', 'processing')
        );
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    UPDATE public.messages
    SET status = 'processing', updated_at = v_now
    WHERE tenant_id = p_tenant_id AND conversation_id = v_conversation_id
        AND batch_id = p_batch_id AND direction = 'inbound' AND status = 'batched';

    RETURN v_attempt_id;
END;
$$;

-- The optional single contact reply is staged atomically with the decision.
CREATE FUNCTION public.complete_processing_batch(
    p_tenant_id uuid, p_batch_id uuid, p_attempt_id uuid, p_decision_code text,
    p_send_key text DEFAULT NULL, p_recipient_source_id text DEFAULT NULL, p_content text DEFAULT NULL
) RETURNS boolean
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_conversation public.conversations;
    v_correlation_id uuid;
BEGIN
    SELECT conversation.* INTO v_conversation
    FROM public.conversations AS conversation
    JOIN public.processing_batches AS batch
        ON (batch.tenant_id, batch.conversation_id) = (conversation.tenant_id, conversation.id)
    WHERE batch.tenant_id = p_tenant_id AND batch.id = p_batch_id AND conversation.mode = 'ai'
    FOR NO KEY UPDATE OF conversation;
    IF NOT FOUND THEN
        RETURN false;
    END IF;

    UPDATE public.processing_batches
    SET status = 'completed', locked_at = NULL, lock_expires_at = NULL,
        decision_code = p_decision_code, completed_at = clock_timestamp(), updated_at = clock_timestamp()
    WHERE tenant_id = p_tenant_id AND id = p_batch_id AND status = 'processing'
        AND attempt_id = p_attempt_id AND lock_expires_at > clock_timestamp()
    RETURNING correlation_id INTO v_correlation_id;
    IF NOT FOUND THEN
        RETURN false;
    END IF;

    UPDATE public.messages
    SET status = 'processed', updated_at = clock_timestamp()
    WHERE tenant_id = p_tenant_id AND conversation_id = v_conversation.id
        AND batch_id = p_batch_id AND direction = 'inbound' AND status = 'processing';

    IF p_send_key IS NOT NULL THEN
        INSERT INTO public.messages (
            tenant_id, conversation_id, channel_account_id, batch_id, direction, origin,
            recipient_kind, recipient_source_id, purpose, local_send_key, message_type,
            content, status, correlation_id
        ) VALUES (
            p_tenant_id, v_conversation.id, v_conversation.channel_account_id, p_batch_id,
            'outbound', 'agent', 'contact', p_recipient_source_id, 'batch_reply', p_send_key,
            'text', p_content, 'pending', v_correlation_id
        );
    END IF;

    RETURN true;
END;
$$;

CREATE FUNCTION public.apply_open_handoff() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    UPDATE public.conversations SET status = 'human', updated_at = clock_timestamp()
    WHERE tenant_id = NEW.tenant_id AND id = NEW.conversation_id AND lead_id = NEW.lead_id
        AND mode IN ('ai', 'human');
    IF NOT FOUND THEN
        RAISE check_violation USING MESSAGE = 'Handoff requires an open conversation and its lead';
    END IF;

    -- Close admission before scanning inbound messages so a concurrent
    -- admission that commits first is included in the handoff.
    UPDATE public.processing_batches
    SET status = 'completed', locked_at = NULL, lock_expires_at = NULL,
        decision_code = 'human_mode', completed_at = clock_timestamp(), updated_at = clock_timestamp()
    WHERE tenant_id = NEW.tenant_id AND conversation_id = NEW.conversation_id
        AND status IN ('waiting', 'locked', 'processing');

    UPDATE public.messages
    SET status = 'ignored', updated_at = clock_timestamp()
    WHERE tenant_id = NEW.tenant_id AND conversation_id = NEW.conversation_id AND direction = 'inbound'
        AND status IN ('received', 'batched', 'processing');

    -- In-flight work stays reconcilable, but a later negative receipt cannot requeue it.
    UPDATE public.messages
    SET status = CASE WHEN status IN ('pending', 'failed') THEN 'cancelled' ELSE status END,
        invalidated_at = clock_timestamp(), updated_at = clock_timestamp()
    WHERE tenant_id = NEW.tenant_id AND conversation_id = NEW.conversation_id AND direction = 'outbound'
        AND origin = 'agent' AND recipient_kind = 'contact'
        AND status IN ('pending', 'sending', 'pending_external', 'failed')
        AND invalidated_at IS NULL;

    RETURN NEW;
END;
$$;

CREATE TRIGGER handoffs_apply_open
    AFTER INSERT OR UPDATE OF status ON public.handoffs FOR EACH ROW
    WHEN (NEW.status IN ('requested', 'assigned', 'in_service'))
    EXECUTE FUNCTION public.apply_open_handoff();

CREATE FUNCTION public.guard_automatic_conversation() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF EXISTS (
        SELECT FROM public.handoffs
        WHERE tenant_id = NEW.tenant_id AND conversation_id = NEW.id
            AND status IN ('requested', 'assigned', 'in_service')
    ) THEN
        RAISE check_violation USING MESSAGE = 'Active handoff blocks automatic processing';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER conversations_guard_automatic
    BEFORE UPDATE OF status ON public.conversations FOR EACH ROW
    WHEN (NEW.status IN ('active', 'waiting_customer'))
    EXECUTE FUNCTION public.guard_automatic_conversation();

CREATE FUNCTION public.claim_outbound_message(
    p_tenant_id uuid, p_message_id uuid, p_lease interval
) RETURNS uuid
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_conversation_id uuid;
    v_requires_ai boolean;
    v_mode text;
    v_now timestamptz;
    v_attempt_id uuid := gen_random_uuid();
BEGIN
    IF p_lease IS NULL OR p_lease <= interval '0' THEN
        RAISE invalid_parameter_value USING MESSAGE = 'A positive outbound lease is required';
    END IF;

    SELECT conversation_id, origin = 'agent' AND recipient_kind = 'contact'
    INTO v_conversation_id, v_requires_ai
    FROM public.messages
    WHERE tenant_id = p_tenant_id AND id = p_message_id AND direction = 'outbound';
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    IF v_requires_ai THEN
        SELECT mode INTO v_mode FROM public.conversations
        WHERE tenant_id = p_tenant_id AND id = v_conversation_id FOR NO KEY UPDATE;
        IF v_mode IS DISTINCT FROM 'ai' THEN
            RETURN NULL;
        END IF;
    END IF;

    v_now := clock_timestamp();
    UPDATE public.messages
    SET status = 'sending', attempt_id = v_attempt_id, attempts = attempts + 1,
        locked_at = v_now, lock_expires_at = v_now + p_lease, updated_at = v_now,
        error_code = NULL
    WHERE tenant_id = p_tenant_id AND id = p_message_id
        AND direction = 'outbound' AND status = 'pending'
    RETURNING attempt_id INTO v_attempt_id;
    RETURN v_attempt_id;
END;
$$;

CREATE FUNCTION public.finish_outbound_message(
    p_tenant_id uuid, p_message_id uuid, p_attempt_id uuid, p_outcome text,
    p_external_message_id text DEFAULT NULL, p_provider_receipt text DEFAULT NULL,
    p_error_code text DEFAULT NULL
) RETURNS boolean
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF p_outcome IS NULL OR p_outcome NOT IN ('sent', 'failed', 'pending_external') THEN
        RAISE invalid_parameter_value USING MESSAGE = 'Invalid outbound outcome';
    END IF;

    UPDATE public.messages
    SET status = CASE WHEN p_outcome = 'failed' AND invalidated_at IS NOT NULL
            THEN 'cancelled' ELSE p_outcome END,
        locked_at = NULL, lock_expires_at = NULL,
        external_message_id = coalesce(p_external_message_id, external_message_id),
        provider_receipt = coalesce(p_provider_receipt, provider_receipt),
        accepted_at = CASE WHEN p_outcome = 'sent' THEN clock_timestamp() END,
        error_code = p_error_code, updated_at = clock_timestamp()
    WHERE tenant_id = p_tenant_id AND id = p_message_id AND direction = 'outbound'
        AND status = 'sending' AND attempt_id = p_attempt_id AND lock_expires_at > clock_timestamp();
    RETURN FOUND;
END;
$$;

CREATE FUNCTION public.expire_outbound_message(p_tenant_id uuid, p_message_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    UPDATE public.messages
    SET status = 'pending_external', locked_at = NULL, lock_expires_at = NULL,
        error_code = 'lease_expired', updated_at = clock_timestamp()
    WHERE tenant_id = p_tenant_id AND id = p_message_id AND direction = 'outbound'
        AND status = 'sending' AND lock_expires_at <= clock_timestamp();
    RETURN FOUND;
END;
$$;

-- Reconciliation may confirm acceptance or permit retry after verified absence.
-- A failed, known pre-send attempt can also be retried on explicit evidence.
CREATE FUNCTION public.reconcile_outbound_message(
    p_tenant_id uuid, p_message_id uuid, p_attempt_id uuid, p_outcome text, p_evidence text,
    p_external_message_id text DEFAULT NULL
) RETURNS boolean
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF p_outcome IS NULL OR p_outcome NOT IN ('sent', 'pending') OR NULLIF(p_evidence, '') IS NULL THEN
        RAISE invalid_parameter_value USING MESSAGE = 'An outbound reconciliation outcome and evidence are required';
    END IF;

    UPDATE public.messages
    SET status = CASE WHEN p_outcome = 'pending' AND invalidated_at IS NOT NULL
            THEN 'cancelled' ELSE p_outcome END,
        accepted_at = CASE WHEN p_outcome = 'sent' THEN clock_timestamp() END,
        external_message_id = CASE WHEN p_outcome = 'sent'
            THEN coalesce(p_external_message_id, external_message_id) END,
        provider_receipt = CASE WHEN p_outcome = 'sent' THEN p_evidence END,
        reconciliation_receipt = p_evidence, updated_at = clock_timestamp(), error_code = NULL
    WHERE tenant_id = p_tenant_id AND id = p_message_id AND direction = 'outbound'
        AND attempt_id = p_attempt_id
        AND (status = 'pending_external' OR (status = 'failed' AND p_outcome = 'pending'));
    RETURN FOUND;
END;
$$;
