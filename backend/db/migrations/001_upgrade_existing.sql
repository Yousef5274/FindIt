-- =====================================================================
-- Migration 001: upgrade the existing Supabase database to db/schema.sql
--
-- The existing database (13 tables) was created before the final design.
-- This script adds what the design needs and keeps all existing data
-- (users, badges). It runs in one transaction: if any step fails,
-- nothing is changed. It is safe to run more than once.
--
-- Changes:
--   * roles      staff -> guard, admin -> supervisor (System Administrator removed, section 4.4)
--   * statuses   reports use Open / Matched / Claimed / Recovered / Closed / Expired (FR 5.1)
--   * reports    approximate_time -> event_time_from / event_time_to (time window, FR 3.3)
--   * handovers  receiver_id -> finder_id; one QR secret per party (FR 13.3) replaces qr_token_hash
--   * new columns on users, reports, report_images, ai_matches, claims,
--     conversations, messages, notifications, rewards, badges, audit_logs
--   * new tables item_categories, match_weights, conversation_flags, desk_items,
--     disputes, dispute_evidence, reward_items, redemptions, disposal_requests
-- =====================================================================

BEGIN;

-- ---------------------------------------------------------------------
-- Functions
-- ---------------------------------------------------------------------

CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION audit_logs_append_only()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'UPDATE'
       AND OLD.actor_id IS NOT NULL
       AND NEW.actor_id IS NULL
       AND (NEW.id, NEW.action, NEW.entity_type, NEW.entity_id, NEW.details,
            NEW.before_value, NEW.after_value, NEW.ip_address, NEW.created_at)
           IS NOT DISTINCT FROM
           (OLD.id, OLD.action, OLD.entity_type, OLD.entity_id, OLD.details,
            OLD.before_value, OLD.after_value, OLD.ip_address, OLD.created_at)
    THEN
        RETURN NEW;
    END IF;

    RAISE EXCEPTION 'audit_logs is append-only: % is not allowed', TG_OP;
END;
$$;


-- ---------------------------------------------------------------------
-- SS1 users
-- ---------------------------------------------------------------------

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
UPDATE users SET role = 'guard'      WHERE role = 'staff';
UPDATE users SET role = 'supervisor' WHERE role = 'admin';

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS display_name          varchar(80),
    ADD COLUMN IF NOT EXISTS faculty               varchar(100),
    ADD COLUMN IF NOT EXISTS alert_mode            varchar(10) NOT NULL DEFAULT 'in_app',
    ADD COLUMN IF NOT EXISTS daily_digest          boolean     NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS failed_login_count    integer     NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS locked_until          timestamptz,
    ADD COLUMN IF NOT EXISTS review_locked         boolean     NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS last_active_at        timestamptz,
    ADD COLUMN IF NOT EXISTS deletion_requested_at timestamptz;

ALTER TABLE users
    ADD CONSTRAINT users_role_check CHECK (role IN ('student', 'guard', 'supervisor')),
    DROP CONSTRAINT IF EXISTS users_alert_mode_check,
    ADD CONSTRAINT users_alert_mode_check CHECK (alert_mode IN ('push', 'in_app', 'email')),
    DROP CONSTRAINT IF EXISTS users_failed_login_count_check,
    ADD CONSTRAINT users_failed_login_count_check CHECK (failed_login_count >= 0);

-- The UNIQUE constraint on email already has an index, so this one is redundant.
DROP INDEX IF EXISTS idx_users_email;


-- ---------------------------------------------------------------------
-- SS2 item_categories + reports
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS item_categories (
    name            varchar(100) NOT NULL,
    is_high_value   boolean      NOT NULL DEFAULT false,
    retention_days  integer      NOT NULL DEFAULT 60,
    updated_by      uuid,
    updated_at      timestamptz  NOT NULL DEFAULT now(),

    CONSTRAINT item_categories_pkey PRIMARY KEY (name),
    CONSTRAINT item_categories_retention_days_check CHECK (retention_days > 0),
    CONSTRAINT item_categories_updated_by_fkey FOREIGN KEY (updated_by)
        REFERENCES users (id) ON DELETE SET NULL
);

INSERT INTO item_categories (name, is_high_value) VALUES
    ('Electronics',        true),
    ('ID & Cards',         true),
    ('Wallets & Purses',   true),
    ('Keys',               false),
    ('Bags',               false),
    ('Books & Stationery', false),
    ('Clothing',           false),
    ('Accessories',        false),
    ('Personal Items',     false),
    ('Other',              false)
ON CONFLICT (name) DO NOTHING;

-- Keep any category already used by a report, so the new foreign key holds.
INSERT INTO item_categories (name)
SELECT DISTINCT category FROM reports
ON CONFLICT (name) DO NOTHING;

ALTER TABLE reports
    ADD COLUMN IF NOT EXISTS campus          varchar(50)  NOT NULL DEFAULT 'main',
    ADD COLUMN IF NOT EXISTS event_time_from time,
    ADD COLUMN IF NOT EXISTS event_time_to   time,
    ADD COLUMN IF NOT EXISTS custody         varchar(20),
    ADD COLUMN IF NOT EXISTS close_reason    varchar(200),
    ADD COLUMN IF NOT EXISTS reopen_count    integer      NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS expires_at      timestamptz  NOT NULL DEFAULT (now() + interval '30 days'),
    ADD COLUMN IF NOT EXISTS recovered_at    timestamptz;

-- approximate_time becomes the start of the time window.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema = 'public' AND table_name = 'reports'
                 AND column_name = 'approximate_time') THEN
        UPDATE reports SET event_time_from = approximate_time
        WHERE event_time_from IS NULL AND approximate_time IS NOT NULL;
        ALTER TABLE reports DROP COLUMN approximate_time;
    END IF;
END;
$$;

ALTER TABLE reports DROP CONSTRAINT IF EXISTS reports_status_check;
UPDATE reports SET status = 'open'      WHERE status = 'under_review';
UPDATE reports SET status = 'recovered' WHERE status = 'resolved';
UPDATE reports SET status = 'closed'    WHERE status = 'rejected';

ALTER TABLE reports
    ADD CONSTRAINT reports_status_check
        CHECK (status IN ('open', 'matched', 'claimed', 'recovered', 'closed', 'expired')),
    DROP CONSTRAINT IF EXISTS reports_report_type_check,
    ADD CONSTRAINT reports_report_type_check CHECK (report_type IN ('lost', 'found')),
    DROP CONSTRAINT IF EXISTS reports_category_fkey,
    ADD CONSTRAINT reports_category_fkey FOREIGN KEY (category)
        REFERENCES item_categories (name) ON UPDATE CASCADE,
    DROP CONSTRAINT IF EXISTS reports_custody_check,
    ADD CONSTRAINT reports_custody_check
        CHECK (custody IS NULL OR custody IN ('with_finder', 'at_desk')),
    DROP CONSTRAINT IF EXISTS reports_custody_found_check,
    ADD CONSTRAINT reports_custody_found_check
        CHECK (report_type = 'found' OR custody IS NULL),
    DROP CONSTRAINT IF EXISTS reports_reopen_count_check,
    ADD CONSTRAINT reports_reopen_count_check CHECK (reopen_count BETWEEN 0 AND 1),
    DROP CONSTRAINT IF EXISTS reports_time_window_check,
    ADD CONSTRAINT reports_time_window_check
        CHECK (event_time_from IS NULL OR event_time_to IS NULL OR event_time_from <= event_time_to);


-- ---------------------------------------------------------------------
-- SS3 report_images
-- ---------------------------------------------------------------------

ALTER TABLE report_images
    ADD COLUMN IF NOT EXISTS original_path      text,
    ADD COLUMN IF NOT EXISTS is_blurred         boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS exif_removed       boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS quality_ok         boolean,
    ADD COLUMN IF NOT EXISTS ocr_text           text,
    ADD COLUMN IF NOT EXISTS suggested_category varchar(100),
    ADD COLUMN IF NOT EXISTS suggested_color    varchar(100),
    ADD COLUMN IF NOT EXISTS suggested_brand    varchar(100);


-- ---------------------------------------------------------------------
-- SS4 ai_matches + match_weights
-- ---------------------------------------------------------------------

ALTER TABLE ai_matches
    ADD COLUMN IF NOT EXISTS explanation  text,
    ADD COLUMN IF NOT EXISTS notified_at  timestamptz,
    ADD COLUMN IF NOT EXISTS decided_at   timestamptz;

ALTER TABLE ai_matches
    DROP CONSTRAINT IF EXISTS ai_matches_status_check,
    ADD CONSTRAINT ai_matches_status_check CHECK (status IN ('suggested', 'accepted', 'rejected'));

CREATE TABLE IF NOT EXISTS match_weights (
    factor      varchar(30)   NOT NULL,
    weight      numeric(4,3)  NOT NULL,
    updated_at  timestamptz   NOT NULL DEFAULT now(),

    CONSTRAINT match_weights_pkey PRIMARY KEY (factor),
    CONSTRAINT match_weights_factor_check
        CHECK (factor IN ('visual', 'text', 'place_time', 'ocr', 'attributes')),
    CONSTRAINT match_weights_weight_check CHECK (weight >= 0 AND weight <= 1)
);

INSERT INTO match_weights (factor, weight) VALUES
    ('visual',     0.300),
    ('text',       0.250),
    ('place_time', 0.200),
    ('ocr',        0.150),
    ('attributes', 0.100)
ON CONFLICT (factor) DO NOTHING;


-- ---------------------------------------------------------------------
-- SS5 claims + handovers
-- ---------------------------------------------------------------------

ALTER TABLE claims
    ADD COLUMN IF NOT EXISTS match_id       uuid,
    ADD COLUMN IF NOT EXISTS answer_correct boolean,
    ADD COLUMN IF NOT EXISTS risk_score     smallint NOT NULL DEFAULT 0;

ALTER TABLE claims
    DROP CONSTRAINT IF EXISTS claims_match_id_fkey,
    ADD CONSTRAINT claims_match_id_fkey FOREIGN KEY (match_id)
        REFERENCES ai_matches (id) ON DELETE SET NULL,
    DROP CONSTRAINT IF EXISTS claims_status_check,
    ADD CONSTRAINT claims_status_check
        CHECK (status IN ('pending', 'approved', 'rejected', 'disputed', 'completed', 'cancelled')),
    DROP CONSTRAINT IF EXISTS claims_risk_score_check,
    ADD CONSTRAINT claims_risk_score_check CHECK (risk_score BETWEEN 0 AND 100);

ALTER TABLE handovers
    ADD COLUMN IF NOT EXISTS finder_id         uuid,
    ADD COLUMN IF NOT EXISTS method            varchar(20) NOT NULL DEFAULT 'desk',
    ADD COLUMN IF NOT EXISTS owner_secret      text,
    ADD COLUMN IF NOT EXISTS finder_secret     text,
    ADD COLUMN IF NOT EXISTS owner_scanned_at  timestamptz,
    ADD COLUMN IF NOT EXISTS finder_scanned_at timestamptz,
    ADD COLUMN IF NOT EXISTS id_checked        boolean     NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS expires_at        timestamptz NOT NULL DEFAULT (now() + interval '48 hours');

-- receiver_id becomes finder_id; old single-token rows get a fresh owner secret.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema = 'public' AND table_name = 'handovers'
                 AND column_name = 'receiver_id') THEN
        UPDATE handovers SET finder_id = receiver_id WHERE finder_id IS NULL;
        ALTER TABLE handovers DROP CONSTRAINT IF EXISTS handovers_check;
        ALTER TABLE handovers DROP COLUMN receiver_id;
    END IF;
END;
$$;

UPDATE handovers SET owner_secret = md5(random()::text || id::text) WHERE owner_secret IS NULL;
ALTER TABLE handovers ALTER COLUMN owner_secret SET NOT NULL;
ALTER TABLE handovers DROP COLUMN IF EXISTS qr_token_hash;

ALTER TABLE handovers
    DROP CONSTRAINT IF EXISTS handovers_claim_id_key,
    ADD CONSTRAINT handovers_claim_id_key UNIQUE (claim_id),
    DROP CONSTRAINT IF EXISTS handovers_finder_id_fkey,
    ADD CONSTRAINT handovers_finder_id_fkey FOREIGN KEY (finder_id) REFERENCES users (id),
    DROP CONSTRAINT IF EXISTS handovers_check,
    ADD CONSTRAINT handovers_check CHECK (finder_id IS NULL OR owner_id <> finder_id),
    DROP CONSTRAINT IF EXISTS handovers_method_check,
    ADD CONSTRAINT handovers_method_check CHECK (method IN ('desk', 'safe_zone', 'in_person')),
    DROP CONSTRAINT IF EXISTS handovers_status_check,
    ADD CONSTRAINT handovers_status_check
        CHECK (status IN ('pending', 'completed', 'cancelled', 'expired'));


-- ---------------------------------------------------------------------
-- SS6 conversations, messages, conversation_flags, notifications
-- ---------------------------------------------------------------------

ALTER TABLE conversations
    ADD COLUMN IF NOT EXISTS claim_id    uuid,
    ADD COLUMN IF NOT EXISTS status      varchar(20) NOT NULL DEFAULT 'open',
    ADD COLUMN IF NOT EXISTS blocked_by  uuid,
    ADD COLUMN IF NOT EXISTS closed_at   timestamptz,
    ADD COLUMN IF NOT EXISTS archived_at timestamptz;

ALTER TABLE conversations
    DROP CONSTRAINT IF EXISTS conversations_claim_id_fkey,
    ADD CONSTRAINT conversations_claim_id_fkey FOREIGN KEY (claim_id)
        REFERENCES claims (id) ON DELETE SET NULL,
    DROP CONSTRAINT IF EXISTS conversations_blocked_by_fkey,
    ADD CONSTRAINT conversations_blocked_by_fkey FOREIGN KEY (blocked_by)
        REFERENCES users (id) ON DELETE SET NULL,
    DROP CONSTRAINT IF EXISTS conversations_status_check,
    ADD CONSTRAINT conversations_status_check
        CHECK (status IN ('open', 'blocked', 'closed', 'archived'));

ALTER TABLE messages
    ADD COLUMN IF NOT EXISTS contained_contact boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS conversation_flags (
    id                uuid         NOT NULL DEFAULT gen_random_uuid(),
    conversation_id   uuid         NOT NULL,
    reporter_id       uuid         NOT NULL,
    reported_user_id  uuid         NOT NULL,
    action            varchar(10)  NOT NULL,
    reason            text,
    created_at        timestamptz  NOT NULL DEFAULT now(),

    CONSTRAINT conversation_flags_pkey PRIMARY KEY (id),
    CONSTRAINT conversation_flags_conversation_id_fkey FOREIGN KEY (conversation_id)
        REFERENCES conversations (id) ON DELETE CASCADE,
    CONSTRAINT conversation_flags_reporter_id_fkey FOREIGN KEY (reporter_id)
        REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT conversation_flags_reported_user_id_fkey FOREIGN KEY (reported_user_id)
        REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT conversation_flags_action_check CHECK (action IN ('report', 'block'))
);

ALTER TABLE notifications
    ADD COLUMN IF NOT EXISTS channel varchar(10) NOT NULL DEFAULT 'in_app',
    ADD COLUMN IF NOT EXISTS sent_at timestamptz;

ALTER TABLE notifications
    DROP CONSTRAINT IF EXISTS notifications_channel_check,
    ADD CONSTRAINT notifications_channel_check CHECK (channel IN ('push', 'in_app', 'email'));


-- ---------------------------------------------------------------------
-- SS7 desk_items, disputes, dispute_evidence
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS desk_items (
    id              uuid         NOT NULL DEFAULT gen_random_uuid(),
    report_id       uuid         NOT NULL,
    label_code      varchar(20)  NOT NULL,
    shelf_location  varchar(50)  NOT NULL,
    logged_by       uuid         NOT NULL,
    status          varchar(20)  NOT NULL DEFAULT 'stored',
    released_to     uuid,
    released_by     uuid,
    released_at     timestamptz,
    id_checked      boolean      NOT NULL DEFAULT false,
    created_at      timestamptz  NOT NULL DEFAULT now(),
    updated_at      timestamptz  NOT NULL DEFAULT now(),

    CONSTRAINT desk_items_pkey PRIMARY KEY (id),
    CONSTRAINT desk_items_report_id_key UNIQUE (report_id),
    CONSTRAINT desk_items_label_code_key UNIQUE (label_code),
    CONSTRAINT desk_items_report_id_fkey FOREIGN KEY (report_id)
        REFERENCES reports (id) ON DELETE RESTRICT,
    CONSTRAINT desk_items_logged_by_fkey FOREIGN KEY (logged_by)
        REFERENCES users (id),
    CONSTRAINT desk_items_released_to_fkey FOREIGN KEY (released_to)
        REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT desk_items_released_by_fkey FOREIGN KEY (released_by)
        REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT desk_items_status_check
        CHECK (status IN ('stored', 'released', 'donated', 'disposed'))
);

CREATE TABLE IF NOT EXISTS disputes (
    id                 uuid         NOT NULL DEFAULT gen_random_uuid(),
    report_id          uuid         NOT NULL,
    assigned_to        uuid,
    status             varchar(20)  NOT NULL DEFAULT 'open',
    evidence_deadline  timestamptz  NOT NULL DEFAULT (now() + interval '3 days'),
    winner_claim_id    uuid,
    decision_notes     text,
    decided_by         uuid,
    decided_at         timestamptz,
    created_at         timestamptz  NOT NULL DEFAULT now(),

    CONSTRAINT disputes_pkey PRIMARY KEY (id),
    CONSTRAINT disputes_report_id_fkey FOREIGN KEY (report_id)
        REFERENCES reports (id) ON DELETE CASCADE,
    CONSTRAINT disputes_assigned_to_fkey FOREIGN KEY (assigned_to)
        REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT disputes_winner_claim_id_fkey FOREIGN KEY (winner_claim_id)
        REFERENCES claims (id) ON DELETE SET NULL,
    CONSTRAINT disputes_decided_by_fkey FOREIGN KEY (decided_by)
        REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT disputes_status_check CHECK (status IN ('open', 'decided'))
);

CREATE TABLE IF NOT EXISTS dispute_evidence (
    id           uuid         NOT NULL DEFAULT gen_random_uuid(),
    dispute_id   uuid         NOT NULL,
    claim_id     uuid         NOT NULL,
    uploaded_by  uuid         NOT NULL,
    file_url     text         NOT NULL,
    note         text,
    created_at   timestamptz  NOT NULL DEFAULT now(),

    CONSTRAINT dispute_evidence_pkey PRIMARY KEY (id),
    CONSTRAINT dispute_evidence_dispute_id_fkey FOREIGN KEY (dispute_id)
        REFERENCES disputes (id) ON DELETE CASCADE,
    CONSTRAINT dispute_evidence_claim_id_fkey FOREIGN KEY (claim_id)
        REFERENCES claims (id) ON DELETE CASCADE,
    CONSTRAINT dispute_evidence_uploaded_by_fkey FOREIGN KEY (uploaded_by)
        REFERENCES users (id) ON DELETE CASCADE
);


-- ---------------------------------------------------------------------
-- SS8 rewards, badges, reward_items, redemptions
-- ---------------------------------------------------------------------

ALTER TABLE rewards
    ADD COLUMN IF NOT EXISTS claim_id uuid;

ALTER TABLE rewards
    DROP CONSTRAINT IF EXISTS rewards_claim_id_fkey,
    ADD CONSTRAINT rewards_claim_id_fkey FOREIGN KEY (claim_id)
        REFERENCES claims (id) ON DELETE SET NULL,
    DROP CONSTRAINT IF EXISTS rewards_points_check,
    ADD CONSTRAINT rewards_points_check CHECK (points <> 0);

ALTER TABLE badges
    ADD COLUMN IF NOT EXISTS returns_required integer;

ALTER TABLE badges
    DROP CONSTRAINT IF EXISTS badges_returns_required_check,
    ADD CONSTRAINT badges_returns_required_check
        CHECK (returns_required IS NULL OR returns_required > 0);

INSERT INTO badges (name, description, icon, points_required, returns_required) VALUES
    ('First Return',    'Returned your first item to its owner',  'medal',  0, 1),
    ('Super Sherlock',  'Returned 5 items to their owners',       'award',  0, 5),
    ('Legend Sherlock', 'Returned 10 items to their owners',      'crown',  0, 10)
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS reward_items (
    id           uuid          NOT NULL DEFAULT gen_random_uuid(),
    name         varchar(100)  NOT NULL,
    description  text,
    cost_points  integer       NOT NULL,
    stock        integer       NOT NULL DEFAULT 0,
    is_active    boolean       NOT NULL DEFAULT true,
    created_at   timestamptz   NOT NULL DEFAULT now(),

    CONSTRAINT reward_items_pkey PRIMARY KEY (id),
    CONSTRAINT reward_items_name_key UNIQUE (name),
    CONSTRAINT reward_items_cost_points_check CHECK (cost_points > 0),
    CONSTRAINT reward_items_stock_check CHECK (stock >= 0)
);

CREATE TABLE IF NOT EXISTS redemptions (
    id              uuid         NOT NULL DEFAULT gen_random_uuid(),
    user_id         uuid         NOT NULL,
    reward_item_id  uuid         NOT NULL,
    points_spent    integer      NOT NULL,
    voucher_code    varchar(20)  NOT NULL,
    created_at      timestamptz  NOT NULL DEFAULT now(),

    CONSTRAINT redemptions_pkey PRIMARY KEY (id),
    CONSTRAINT redemptions_voucher_code_key UNIQUE (voucher_code),
    CONSTRAINT redemptions_user_id_fkey FOREIGN KEY (user_id)
        REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT redemptions_reward_item_id_fkey FOREIGN KEY (reward_item_id)
        REFERENCES reward_items (id) ON DELETE RESTRICT,
    CONSTRAINT redemptions_points_spent_check CHECK (points_spent > 0)
);


-- ---------------------------------------------------------------------
-- SS10 disposal_requests + audit_logs
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS disposal_requests (
    id            uuid         NOT NULL DEFAULT gen_random_uuid(),
    desk_item_id  uuid         NOT NULL,
    kind          varchar(10)  NOT NULL,
    status        varchar(20)  NOT NULL DEFAULT 'pending',
    note          text,
    requested_at  timestamptz  NOT NULL DEFAULT now(),
    decided_by    uuid,
    decided_at    timestamptz,

    CONSTRAINT disposal_requests_pkey PRIMARY KEY (id),
    CONSTRAINT disposal_requests_desk_item_id_fkey FOREIGN KEY (desk_item_id)
        REFERENCES desk_items (id) ON DELETE CASCADE,
    CONSTRAINT disposal_requests_decided_by_fkey FOREIGN KEY (decided_by)
        REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT disposal_requests_kind_check CHECK (kind IN ('donate', 'dispose')),
    CONSTRAINT disposal_requests_status_check CHECK (status IN ('pending', 'approved', 'rejected'))
);

ALTER TABLE audit_logs
    ADD COLUMN IF NOT EXISTS before_value jsonb,
    ADD COLUMN IF NOT EXISTS after_value  jsonb;


-- ---------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_users_role                 ON users (role);
CREATE INDEX IF NOT EXISTS idx_reports_building_date      ON reports (building, event_date);
CREATE INDEX IF NOT EXISTS idx_reports_expiry             ON reports (status, expires_at);
CREATE INDEX IF NOT EXISTS idx_claims_status              ON claims (status, created_at);
CREATE INDEX IF NOT EXISTS idx_conversations_one          ON conversations (participant_one);
CREATE INDEX IF NOT EXISTS idx_conversations_two          ON conversations (participant_two);
CREATE INDEX IF NOT EXISTS idx_conversation_flags_conv    ON conversation_flags (conversation_id);
CREATE INDEX IF NOT EXISTS idx_desk_items_status          ON desk_items (status);
CREATE INDEX IF NOT EXISTS idx_disputes_status            ON disputes (status);
CREATE UNIQUE INDEX IF NOT EXISTS uq_disputes_open_report ON disputes (report_id) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS idx_dispute_evidence_dispute   ON dispute_evidence (dispute_id);
CREATE INDEX IF NOT EXISTS idx_redemptions_user           ON redemptions (user_id);
CREATE INDEX IF NOT EXISTS idx_disposal_requests_status   ON disposal_requests (status);
CREATE UNIQUE INDEX IF NOT EXISTS uq_disposal_pending_item ON disposal_requests (desk_item_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_audit_actor                ON audit_logs (actor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_action               ON audit_logs (action);


-- ---------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------

DROP TRIGGER IF EXISTS desk_items_updated_at ON desk_items;
CREATE TRIGGER desk_items_updated_at BEFORE UPDATE ON desk_items
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

DROP TRIGGER IF EXISTS item_categories_updated_at ON item_categories;
CREATE TRIGGER item_categories_updated_at BEFORE UPDATE ON item_categories
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

DROP TRIGGER IF EXISTS audit_logs_append_only ON audit_logs;
CREATE TRIGGER audit_logs_append_only BEFORE UPDATE OR DELETE ON audit_logs
    FOR EACH ROW EXECUTE FUNCTION audit_logs_append_only();


-- ---------------------------------------------------------------------
-- Row-level security on every table (already on for the 13 existing
-- tables in Supabase; repeating it changes nothing there)
-- ---------------------------------------------------------------------

ALTER TABLE users              ENABLE ROW LEVEL SECURITY;
ALTER TABLE reports            ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_images      ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_matches         ENABLE ROW LEVEL SECURITY;
ALTER TABLE claims             ENABLE ROW LEVEL SECURITY;
ALTER TABLE handovers          ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversations      ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages           ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications      ENABLE ROW LEVEL SECURITY;
ALTER TABLE rewards            ENABLE ROW LEVEL SECURITY;
ALTER TABLE badges             ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_badges        ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs         ENABLE ROW LEVEL SECURITY;
ALTER TABLE item_categories    ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_weights      ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversation_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE desk_items         ENABLE ROW LEVEL SECURITY;
ALTER TABLE disputes           ENABLE ROW LEVEL SECURITY;
ALTER TABLE dispute_evidence   ENABLE ROW LEVEL SECURITY;
ALTER TABLE reward_items       ENABLE ROW LEVEL SECURITY;
ALTER TABLE redemptions        ENABLE ROW LEVEL SECURITY;
ALTER TABLE disposal_requests  ENABLE ROW LEVEL SECURITY;

COMMIT;
