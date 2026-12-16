-- =====================================================================
-- FindIt (Sherlock) - complete database schema (PostgreSQL 15+)
--
-- Use this file to create the database from scratch (empty database).
-- To upgrade the existing Supabase database instead, run
-- migrations/001_upgrade_existing.sql. Both end in the same structure.
--
-- Tables are grouped by the service (subsystem) that owns them,
-- following the Level 1 container diagram:
--   SS1 Account     users
--   SS2 Report      item_categories, reports
--   SS3 Image       report_images
--   SS4 Match       ai_matches, match_weights
--   SS5 Claim       claims, handovers
--   SS6 Message     conversations, messages, conversation_flags, notifications
--   SS7 Desk        desk_items, disputes, dispute_evidence
--   SS8 Reward      rewards, badges, user_badges, reward_items, redemptions
--   SS9 Analytics   (no own tables: reads reports, claims, handovers, desk_items)
--   SS10 Governance item_categories.retention_days, disposal_requests, audit_logs
-- =====================================================================

BEGIN;

-- ---------------------------------------------------------------------
-- Shared helpers
-- ---------------------------------------------------------------------

-- Keeps updated_at current on every UPDATE.
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

-- FR 20.3: the audit log is append-only. Rows can never be edited or deleted.
-- The only change allowed is the automatic "actor_id -> NULL" that happens
-- when a user account is deleted (FR 2.4), so deletions keep the log intact.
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


-- =====================================================================
-- SS1  ACCOUNT SERVICE  (FR 1 Authentication, FR 2 Profile)
-- =====================================================================

CREATE TABLE users (
    id                    uuid         NOT NULL DEFAULT gen_random_uuid(),
    full_name             varchar(150) NOT NULL,
    display_name          varchar(80),                          -- FR 2.2
    email                 varchar(255) NOT NULL,                -- university email only (FR 1.2)
    password_hash         text         NOT NULL,
    phone                 varchar(30),                          -- never shown to other users (FR 2.3)
    avatar_url            text,
    faculty               varchar(100),                         -- FR 2.1
    role                  varchar(20)  NOT NULL DEFAULT 'student',
    is_verified           boolean      NOT NULL DEFAULT false,
    is_active             boolean      NOT NULL DEFAULT true,
    points                integer      NOT NULL DEFAULT 0,      -- reputation balance (FR 16)
    alert_mode            varchar(10)  NOT NULL DEFAULT 'in_app', -- FR 8.3
    daily_digest          boolean      NOT NULL DEFAULT false,    -- FR 8.3
    failed_login_count    integer      NOT NULL DEFAULT 0,      -- FR 1.4
    locked_until          timestamptz,                          -- FR 1.4 (15-minute lock)
    review_locked         boolean      NOT NULL DEFAULT false,  -- FR 12.3 (3 failed claims)
    last_active_at        timestamptz,                          -- FR 1.5 (30-minute staff timeout)
    deletion_requested_at timestamptz,                          -- FR 2.4
    session_version       integer      NOT NULL DEFAULT 0,      -- FR 1.3 logout ends sessions
    created_at            timestamptz  NOT NULL DEFAULT now(),
    updated_at            timestamptz  NOT NULL DEFAULT now(),

    CONSTRAINT users_pkey PRIMARY KEY (id),
    CONSTRAINT users_email_key UNIQUE (email),
    CONSTRAINT users_role_check CHECK (role IN ('student', 'guard', 'supervisor')),
    CONSTRAINT users_points_check CHECK (points >= 0),
    CONSTRAINT users_alert_mode_check CHECK (alert_mode IN ('push', 'in_app', 'email')),
    CONSTRAINT users_failed_login_count_check CHECK (failed_login_count >= 0)
);


-- =====================================================================
-- SS2  REPORT SERVICE  (FR 3 Losses, FR 4 Findings, FR 5 Reports, FR 6 Search)
-- =====================================================================

-- Item categories. Also holds the retention period per category,
-- which the Security Supervisor manages (FR 19.1, default 60 days).
CREATE TABLE item_categories (
    name            varchar(100) NOT NULL,
    is_high_value   boolean      NOT NULL DEFAULT false, -- ID / wallet / device: desk or safe zone only (FR 13.2)
    retention_days  integer      NOT NULL DEFAULT 60,    -- FR 19.1
    updated_by      uuid,
    updated_at      timestamptz  NOT NULL DEFAULT now(),

    CONSTRAINT item_categories_pkey PRIMARY KEY (name),
    CONSTRAINT item_categories_retention_days_check CHECK (retention_days > 0),
    CONSTRAINT item_categories_updated_by_fkey FOREIGN KEY (updated_by)
        REFERENCES users (id) ON DELETE SET NULL
);

CREATE TABLE reports (
    id               uuid          NOT NULL DEFAULT gen_random_uuid(),
    user_id          uuid          NOT NULL,                 -- owner (lost) or finder / officer (found)
    report_type      varchar(10)   NOT NULL,
    item_name        varchar(200)  NOT NULL,
    category         varchar(100)  NOT NULL,
    color            varchar(100),
    brand            varchar(100),
    description      text          NOT NULL,
    private_detail   text,                                   -- hidden detail, AES-256-GCM encrypted (FR 3.4)
    campus           varchar(50)   NOT NULL DEFAULT 'main',  -- FR 11.1 same-campus matching
    location         varchar(200)  NOT NULL,                 -- campus area
    building         varchar(150),                           -- FR 3.3 / 4.2
    floor            varchar(100),
    latitude         numeric(10,7),                          -- map pin
    longitude        numeric(10,7),
    event_date       date          NOT NULL,
    event_time_from  time,                                   -- time window of the loss / find (FR 3.3)
    event_time_to    time,
    custody          varchar(20),                            -- found reports only (FR 4.3)
    status           varchar(30)   NOT NULL DEFAULT 'open',  -- FR 5.1
    close_reason     varchar(200),                           -- FR 5.3
    reopen_count     integer       NOT NULL DEFAULT 0,       -- FR 5.4 (can re-open once)
    expires_at       timestamptz   NOT NULL DEFAULT (now() + interval '30 days'), -- FR 5.4
    recovered_at     timestamptz,                            -- for time-to-recovery (FR 18.1)
    is_active        boolean       NOT NULL DEFAULT true,
    created_at       timestamptz   NOT NULL DEFAULT now(),
    updated_at       timestamptz   NOT NULL DEFAULT now(),

    CONSTRAINT reports_pkey PRIMARY KEY (id),
    CONSTRAINT reports_user_id_fkey FOREIGN KEY (user_id)
        REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT reports_category_fkey FOREIGN KEY (category)
        REFERENCES item_categories (name) ON UPDATE CASCADE,
    CONSTRAINT reports_report_type_check CHECK (report_type IN ('lost', 'found')),
    CONSTRAINT reports_status_check
        CHECK (status IN ('open', 'matched', 'claimed', 'recovered', 'closed', 'expired')),
    CONSTRAINT reports_custody_check
        CHECK (custody IS NULL OR custody IN ('with_finder', 'at_desk')),
    CONSTRAINT reports_custody_found_check
        CHECK (report_type = 'found' OR custody IS NULL),
    CONSTRAINT reports_reopen_count_check CHECK (reopen_count BETWEEN 0 AND 1),
    CONSTRAINT reports_time_window_check
        CHECK (event_time_from IS NULL OR event_time_to IS NULL OR event_time_from <= event_time_to)
);


-- =====================================================================
-- SS3  IMAGE SERVICE  (FR 9 Scanning, FR 10 Privacy)
-- =====================================================================

CREATE TABLE report_images (
    id                  uuid         NOT NULL DEFAULT gen_random_uuid(),
    report_id           uuid         NOT NULL,
    image_url           text         NOT NULL,          -- public, blurred version (FR 10.1)
    storage_path        text,
    original_path       text,                           -- unblurred original, security staff only (FR 10.3)
    is_primary          boolean      NOT NULL DEFAULT false,
    is_blurred          boolean      NOT NULL DEFAULT false, -- FR 10.1
    exif_removed        boolean      NOT NULL DEFAULT false, -- FR 9.4
    quality_ok          boolean,                        -- FR 9.1
    ocr_text            text,                           -- FR 10.2, used for matching only
    suggested_category  varchar(100),                   -- FR 9.3
    suggested_color     varchar(100),
    suggested_brand     varchar(100),
    phash               varchar(16),                    -- visual fingerprint for matching (FR 11.2)
    dominant_color      varchar(7),                     -- FR 9.3
    quality_note        varchar(200),                   -- FR 9.1
    created_at          timestamptz  NOT NULL DEFAULT now(),

    CONSTRAINT report_images_pkey PRIMARY KEY (id),
    CONSTRAINT report_images_report_id_fkey FOREIGN KEY (report_id)
        REFERENCES reports (id) ON DELETE CASCADE
);


-- =====================================================================
-- SS4  MATCH SERVICE  (FR 11 Matching, FR 8.1-8.2 alert thresholds)
-- =====================================================================

CREATE TABLE ai_matches (
    id                uuid          NOT NULL DEFAULT gen_random_uuid(),
    lost_report_id    uuid          NOT NULL,
    found_report_id   uuid          NOT NULL,
    similarity_score  numeric(5,2)  NOT NULL,                  -- 0-100; >= 75 alert, 50-75 "possible" (FR 8.1, 8.2)
    match_details     jsonb         NOT NULL DEFAULT '{}'::jsonb, -- per-factor scores (FR 11.2)
    explanation       text,                                    -- "why matched" (FR 11.3)
    status            varchar(20)   NOT NULL DEFAULT 'suggested',
    notified_at       timestamptz,
    decided_at        timestamptz,                             -- owner confirmed / rejected (FR 11.5)
    created_at        timestamptz   NOT NULL DEFAULT now(),

    CONSTRAINT ai_matches_pkey PRIMARY KEY (id),
    CONSTRAINT ai_matches_lost_report_id_found_report_id_key UNIQUE (lost_report_id, found_report_id),
    CONSTRAINT ai_matches_lost_report_id_fkey FOREIGN KEY (lost_report_id)
        REFERENCES reports (id) ON DELETE CASCADE,
    CONSTRAINT ai_matches_found_report_id_fkey FOREIGN KEY (found_report_id)
        REFERENCES reports (id) ON DELETE CASCADE,
    CONSTRAINT ai_matches_check CHECK (lost_report_id <> found_report_id),
    CONSTRAINT ai_matches_similarity_score_check
        CHECK (similarity_score >= 0 AND similarity_score <= 100),
    CONSTRAINT ai_matches_status_check CHECK (status IN ('suggested', 'accepted', 'rejected'))
);

-- Weights of each similarity factor, tuned from owner feedback (FR 11.2, 11.5).
CREATE TABLE match_weights (
    factor      varchar(30)   NOT NULL,
    weight      numeric(4,3)  NOT NULL,
    updated_at  timestamptz   NOT NULL DEFAULT now(),

    CONSTRAINT match_weights_pkey PRIMARY KEY (factor),
    CONSTRAINT match_weights_factor_check
        CHECK (factor IN ('visual', 'text', 'place_time', 'ocr', 'attributes')),
    CONSTRAINT match_weights_weight_check CHECK (weight >= 0 AND weight <= 1)
);


-- =====================================================================
-- SS5  CLAIM SERVICE  (FR 12 Claims, FR 13 Handover)
-- =====================================================================

CREATE TABLE claims (
    id              uuid         NOT NULL DEFAULT gen_random_uuid(),
    report_id       uuid         NOT NULL,                    -- the found report being claimed
    claimant_id     uuid         NOT NULL,
    match_id        uuid,                                     -- the confirmed match it came from
    private_answer  text         NOT NULL,                    -- answer to the hidden-detail question, encrypted (FR 12.1)
    answer_correct  boolean,                                  -- FR 12.2
    answer_similarity numeric(4,3),                           -- 0-1, answer vs. hidden detail
    risk_score      smallint     NOT NULL DEFAULT 0,          -- shown to the officer (FR 15.1)
    status          varchar(20)  NOT NULL DEFAULT 'pending',
    reviewed_by     uuid,                                     -- officer decision (FR 15.2)
    reviewed_at     timestamptz,
    review_notes    text,
    created_at      timestamptz  NOT NULL DEFAULT now(),
    updated_at      timestamptz  NOT NULL DEFAULT now(),

    CONSTRAINT claims_pkey PRIMARY KEY (id),
    CONSTRAINT claims_report_id_claimant_id_key UNIQUE (report_id, claimant_id),
    CONSTRAINT claims_report_id_fkey FOREIGN KEY (report_id)
        REFERENCES reports (id) ON DELETE CASCADE,
    CONSTRAINT claims_claimant_id_fkey FOREIGN KEY (claimant_id)
        REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT claims_match_id_fkey FOREIGN KEY (match_id)
        REFERENCES ai_matches (id) ON DELETE SET NULL,
    CONSTRAINT claims_reviewed_by_fkey FOREIGN KEY (reviewed_by)
        REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT claims_status_check
        CHECK (status IN ('pending', 'approved', 'rejected', 'disputed', 'completed', 'cancelled')),
    CONSTRAINT claims_risk_score_check CHECK (risk_score BETWEEN 0 AND 100)
);

CREATE TABLE handovers (
    id                 uuid         NOT NULL DEFAULT gen_random_uuid(),
    report_id          uuid         NOT NULL,
    claim_id           uuid         NOT NULL,
    owner_id           uuid         NOT NULL,                 -- the verified owner (claimant)
    finder_id          uuid,                                  -- NULL when the item is at the desk
    method             varchar(20)  NOT NULL DEFAULT 'desk',  -- FR 13.1
    meeting_point      varchar(150),                          -- the safe zone or desk
    owner_secret       text         NOT NULL,                 -- seed of the owner's 60-second QR token (FR 13.3)
    finder_secret      text,                                  -- seed of the finder's QR token
    owner_scanned_at   timestamptz,                           -- FR 13.4
    finder_scanned_at  timestamptz,
    id_checked         boolean      NOT NULL DEFAULT false,   -- FR 14.4
    status             varchar(20)  NOT NULL DEFAULT 'pending',
    scheduled_at       timestamptz,
    expires_at         timestamptz  NOT NULL DEFAULT (now() + interval '48 hours'), -- FR 13.5
    completed_at       timestamptz,
    verified_by        uuid,                                  -- officer who scanned at the desk
    created_at         timestamptz  NOT NULL DEFAULT now(),

    CONSTRAINT handovers_pkey PRIMARY KEY (id),
    CONSTRAINT handovers_claim_id_key UNIQUE (claim_id),
    CONSTRAINT handovers_report_id_fkey FOREIGN KEY (report_id)
        REFERENCES reports (id) ON DELETE RESTRICT,
    CONSTRAINT handovers_claim_id_fkey FOREIGN KEY (claim_id)
        REFERENCES claims (id) ON DELETE RESTRICT,
    CONSTRAINT handovers_owner_id_fkey FOREIGN KEY (owner_id)
        REFERENCES users (id),
    CONSTRAINT handovers_finder_id_fkey FOREIGN KEY (finder_id)
        REFERENCES users (id),
    CONSTRAINT handovers_verified_by_fkey FOREIGN KEY (verified_by)
        REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT handovers_check CHECK (finder_id IS NULL OR owner_id <> finder_id),
    CONSTRAINT handovers_method_check CHECK (method IN ('desk', 'safe_zone', 'in_person')),
    CONSTRAINT handovers_status_check
        CHECK (status IN ('pending', 'completed', 'cancelled', 'expired'))
);


-- =====================================================================
-- SS6  MESSAGE SERVICE  (FR 7 Chat, FR 8 Notifications)
-- =====================================================================

CREATE TABLE conversations (
    id               uuid         NOT NULL DEFAULT gen_random_uuid(),
    report_id        uuid,
    claim_id         uuid,                                    -- opened only after the ownership check (FR 7.1)
    participant_one  uuid         NOT NULL,                   -- owner
    participant_two  uuid         NOT NULL,                   -- finder
    status           varchar(20)  NOT NULL DEFAULT 'open',
    blocked_by       uuid,                                    -- FR 7.3
    closed_at        timestamptz,
    archived_at      timestamptz,                             -- 7 days after the case closes (FR 7.4)
    created_at       timestamptz  NOT NULL DEFAULT now(),

    CONSTRAINT conversations_pkey PRIMARY KEY (id),
    CONSTRAINT conversations_report_id_participant_one_participant_two_key
        UNIQUE (report_id, participant_one, participant_two),
    CONSTRAINT conversations_report_id_fkey FOREIGN KEY (report_id)
        REFERENCES reports (id) ON DELETE SET NULL,
    CONSTRAINT conversations_claim_id_fkey FOREIGN KEY (claim_id)
        REFERENCES claims (id) ON DELETE SET NULL,
    CONSTRAINT conversations_participant_one_fkey FOREIGN KEY (participant_one)
        REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT conversations_participant_two_fkey FOREIGN KEY (participant_two)
        REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT conversations_blocked_by_fkey FOREIGN KEY (blocked_by)
        REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT conversations_check CHECK (participant_one <> participant_two),
    CONSTRAINT conversations_status_check
        CHECK (status IN ('open', 'blocked', 'closed', 'archived'))
);

CREATE TABLE messages (
    id                 uuid         NOT NULL DEFAULT gen_random_uuid(),
    conversation_id    uuid         NOT NULL,
    sender_id          uuid         NOT NULL,
    message_text       text         NOT NULL,                 -- stored already masked (FR 7.2)
    contained_contact  boolean      NOT NULL DEFAULT false,   -- a phone / email / link was masked
    is_read            boolean      NOT NULL DEFAULT false,
    read_at            timestamptz,
    created_at         timestamptz  NOT NULL DEFAULT now(),

    CONSTRAINT messages_pkey PRIMARY KEY (id),
    CONSTRAINT messages_conversation_id_fkey FOREIGN KEY (conversation_id)
        REFERENCES conversations (id) ON DELETE CASCADE,
    CONSTRAINT messages_sender_id_fkey FOREIGN KEY (sender_id)
        REFERENCES users (id) ON DELETE CASCADE
);

-- "Report" or "block" the other user in a chat (FR 7.3).
CREATE TABLE conversation_flags (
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

CREATE TABLE notifications (
    id                 uuid          NOT NULL DEFAULT gen_random_uuid(),
    user_id            uuid          NOT NULL,
    title              varchar(200)  NOT NULL,
    message            text          NOT NULL,
    notification_type  varchar(50)   NOT NULL DEFAULT 'general',
    channel            varchar(10)   NOT NULL DEFAULT 'in_app', -- FR 8.3
    related_report_id  uuid,
    is_read            boolean       NOT NULL DEFAULT false,
    read_at            timestamptz,
    sent_at            timestamptz,                             -- NULL = waiting for the daily digest
    created_at         timestamptz   NOT NULL DEFAULT now(),

    CONSTRAINT notifications_pkey PRIMARY KEY (id),
    CONSTRAINT notifications_user_id_fkey FOREIGN KEY (user_id)
        REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT notifications_related_report_id_fkey FOREIGN KEY (related_report_id)
        REFERENCES reports (id) ON DELETE SET NULL,
    CONSTRAINT notifications_channel_check CHECK (channel IN ('push', 'in_app', 'email'))
);


-- =====================================================================
-- SS7  DESK SERVICE  (FR 14 Intake, FR 15 Verification, FR 17 Disputes)
-- =====================================================================

-- An item handed in at the security desk. Every desk item has a found
-- report, so it goes through the same image processing and matching.
CREATE TABLE desk_items (
    id              uuid         NOT NULL DEFAULT gen_random_uuid(),
    report_id       uuid         NOT NULL,
    label_code      varchar(20)  NOT NULL,                   -- tamper-evident label ID (FR 14.2)
    shelf_location  varchar(50)  NOT NULL,                   -- FR 14.1
    logged_by       uuid         NOT NULL,
    status          varchar(20)  NOT NULL DEFAULT 'stored',
    released_to     uuid,
    released_by     uuid,
    released_at     timestamptz,
    id_checked      boolean      NOT NULL DEFAULT false,     -- FR 14.4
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

-- Created when two or more users pass the ownership check (FR 12.4, 17.1).
CREATE TABLE disputes (
    id                 uuid         NOT NULL DEFAULT gen_random_uuid(),
    report_id          uuid         NOT NULL,
    assigned_to        uuid,                                  -- security supervisor
    status             varchar(20)  NOT NULL DEFAULT 'open',
    evidence_deadline  timestamptz  NOT NULL DEFAULT (now() + interval '3 days'),
    winner_claim_id    uuid,                                  -- FR 17.3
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

-- Evidence uploaded by each claimant (FR 17.2).
CREATE TABLE dispute_evidence (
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


-- =====================================================================
-- SS8  REWARD SERVICE  (FR 16 Rewards)
-- =====================================================================

-- Points history: + after each verified return (FR 16.1), - when redeemed (FR 16.4).
-- users.points holds the current balance.
CREATE TABLE rewards (
    id                 uuid          NOT NULL DEFAULT gen_random_uuid(),
    user_id            uuid          NOT NULL,
    points             integer       NOT NULL,
    reason             varchar(200)  NOT NULL,
    related_report_id  uuid,
    claim_id           uuid,                                   -- the verified return
    created_at         timestamptz   NOT NULL DEFAULT now(),

    CONSTRAINT rewards_pkey PRIMARY KEY (id),
    CONSTRAINT rewards_user_id_fkey FOREIGN KEY (user_id)
        REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT rewards_related_report_id_fkey FOREIGN KEY (related_report_id)
        REFERENCES reports (id) ON DELETE SET NULL,
    CONSTRAINT rewards_claim_id_fkey FOREIGN KEY (claim_id)
        REFERENCES claims (id) ON DELETE SET NULL,
    CONSTRAINT rewards_points_check CHECK (points <> 0)
);

CREATE TABLE badges (
    id                uuid          NOT NULL DEFAULT gen_random_uuid(),
    name              varchar(100)  NOT NULL,
    description       text          NOT NULL,
    icon              varchar(100),
    points_required   integer       NOT NULL DEFAULT 0,
    returns_required  integer,                                 -- 1, 5, 10 verified returns (FR 16.2)
    created_at        timestamptz   NOT NULL DEFAULT now(),

    CONSTRAINT badges_pkey PRIMARY KEY (id),
    CONSTRAINT badges_name_key UNIQUE (name),
    CONSTRAINT badges_points_required_check CHECK (points_required >= 0),
    CONSTRAINT badges_returns_required_check CHECK (returns_required IS NULL OR returns_required > 0)
);

CREATE TABLE user_badges (
    id         uuid         NOT NULL DEFAULT gen_random_uuid(),
    user_id    uuid         NOT NULL,
    badge_id   uuid         NOT NULL,
    earned_at  timestamptz  NOT NULL DEFAULT now(),

    CONSTRAINT user_badges_pkey PRIMARY KEY (id),
    CONSTRAINT user_badges_user_id_badge_id_key UNIQUE (user_id, badge_id),
    CONSTRAINT user_badges_user_id_fkey FOREIGN KEY (user_id)
        REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT user_badges_badge_id_fkey FOREIGN KEY (badge_id)
        REFERENCES badges (id) ON DELETE CASCADE
);

-- Campus-sponsored rewards that points can be redeemed for (FR 16.4).
CREATE TABLE reward_items (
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

CREATE TABLE redemptions (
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


-- =====================================================================
-- SS10 GOVERNANCE SERVICE  (FR 19 Retention, FR 20 Access)
-- Roles live in users.role; retention periods live in item_categories.
-- =====================================================================

-- Items past their retention period, waiting for a supervisor's approval (FR 19.2, 19.3).
CREATE TABLE disposal_requests (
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

-- Every action: who, what, when, before / after values (FR 20.3). Append-only.
CREATE TABLE audit_logs (
    id            uuid          NOT NULL DEFAULT gen_random_uuid(),
    actor_id      uuid,
    action        varchar(100)  NOT NULL,
    entity_type   varchar(100)  NOT NULL,
    entity_id     uuid,
    details       jsonb         NOT NULL DEFAULT '{}'::jsonb,
    before_value  jsonb,
    after_value   jsonb,
    ip_address    inet,
    created_at    timestamptz   NOT NULL DEFAULT now(),

    CONSTRAINT audit_logs_pkey PRIMARY KEY (id),
    CONSTRAINT audit_logs_actor_id_fkey FOREIGN KEY (actor_id)
        REFERENCES users (id) ON DELETE SET NULL
);

-- Uploaded files (photos, originals, dispute evidence). Kept in the database
-- because the hosting server's disk is wiped on every restart.
CREATE TABLE stored_files (
    area        varchar(20)   NOT NULL,
    name        varchar(100)  NOT NULL,
    mime_type   varchar(60)   NOT NULL,
    size_bytes  integer       NOT NULL,
    data        bytea         NOT NULL,
    created_at  timestamptz   NOT NULL DEFAULT now(),

    CONSTRAINT stored_files_pkey PRIMARY KEY (area, name),
    CONSTRAINT stored_files_area_check CHECK (area IN ('public', 'original', 'evidence'))
);


-- =====================================================================
-- Indexes
-- =====================================================================

CREATE INDEX idx_users_role                 ON users (role);
CREATE INDEX idx_reports_user               ON reports (user_id);
CREATE INDEX idx_reports_type               ON reports (report_type);
CREATE INDEX idx_reports_status             ON reports (status);
CREATE INDEX idx_reports_category           ON reports (category);
CREATE INDEX idx_reports_location           ON reports (location);
CREATE INDEX idx_reports_date               ON reports (event_date DESC);
CREATE INDEX idx_reports_building_date      ON reports (building, event_date);
CREATE INDEX idx_reports_expiry             ON reports (status, expires_at);
CREATE INDEX idx_report_images_report       ON report_images (report_id);
CREATE INDEX idx_ai_matches_lost            ON ai_matches (lost_report_id);
CREATE INDEX idx_ai_matches_found           ON ai_matches (found_report_id);
CREATE INDEX idx_claims_report              ON claims (report_id);
CREATE INDEX idx_claims_user                ON claims (claimant_id);
CREATE INDEX idx_claims_status              ON claims (status, created_at);
CREATE INDEX idx_handover_status            ON handovers (status);
CREATE INDEX idx_conversations_one          ON conversations (participant_one);
CREATE INDEX idx_conversations_two          ON conversations (participant_two);
CREATE INDEX idx_messages_conversation      ON messages (conversation_id, created_at);
CREATE INDEX idx_conversation_flags_conv    ON conversation_flags (conversation_id);
CREATE INDEX idx_notifications_user         ON notifications (user_id, is_read);
CREATE INDEX idx_desk_items_status          ON desk_items (status);
CREATE INDEX idx_disputes_status            ON disputes (status);
CREATE UNIQUE INDEX uq_disputes_open_report ON disputes (report_id) WHERE status = 'open';
CREATE INDEX idx_handover_owner             ON handovers (owner_id);
CREATE INDEX idx_handover_finder            ON handovers (finder_id);
CREATE INDEX idx_disposal_status            ON disposal_requests (status);
CREATE INDEX idx_dispute_evidence_dispute   ON dispute_evidence (dispute_id);
CREATE INDEX idx_rewards_user               ON rewards (user_id);
CREATE INDEX idx_redemptions_user           ON redemptions (user_id);
CREATE INDEX idx_disposal_requests_status   ON disposal_requests (status);
CREATE UNIQUE INDEX uq_disposal_pending_item ON disposal_requests (desk_item_id) WHERE status = 'pending';
CREATE INDEX idx_audit_created              ON audit_logs (created_at DESC);
CREATE INDEX idx_audit_actor                ON audit_logs (actor_id, created_at DESC);
CREATE INDEX idx_audit_action               ON audit_logs (action);


-- =====================================================================
-- Triggers
-- =====================================================================

CREATE TRIGGER users_updated_at      BEFORE UPDATE ON users      FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER reports_updated_at    BEFORE UPDATE ON reports    FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER claims_updated_at     BEFORE UPDATE ON claims     FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER desk_items_updated_at BEFORE UPDATE ON desk_items FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER item_categories_updated_at BEFORE UPDATE ON item_categories FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER audit_logs_append_only BEFORE UPDATE OR DELETE ON audit_logs FOR EACH ROW EXECUTE FUNCTION audit_logs_append_only();


-- =====================================================================
-- Row-level security
-- The backend connects as the table owner, which bypasses RLS. Turning it on
-- with no policies blocks Supabase's public REST API from reading the tables.
-- =====================================================================

ALTER TABLE users              ENABLE ROW LEVEL SECURITY;
ALTER TABLE item_categories    ENABLE ROW LEVEL SECURITY;
ALTER TABLE reports            ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_images      ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_matches         ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_weights      ENABLE ROW LEVEL SECURITY;
ALTER TABLE claims             ENABLE ROW LEVEL SECURITY;
ALTER TABLE handovers          ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversations      ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages           ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversation_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications      ENABLE ROW LEVEL SECURITY;
ALTER TABLE desk_items         ENABLE ROW LEVEL SECURITY;
ALTER TABLE disputes           ENABLE ROW LEVEL SECURITY;
ALTER TABLE dispute_evidence   ENABLE ROW LEVEL SECURITY;
ALTER TABLE rewards            ENABLE ROW LEVEL SECURITY;
ALTER TABLE badges             ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_badges        ENABLE ROW LEVEL SECURITY;
ALTER TABLE reward_items       ENABLE ROW LEVEL SECURITY;
ALTER TABLE redemptions        ENABLE ROW LEVEL SECURITY;
ALTER TABLE disposal_requests  ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs         ENABLE ROW LEVEL SECURITY;
ALTER TABLE stored_files       ENABLE ROW LEVEL SECURITY;


-- =====================================================================
-- Reference data the app needs to work (demo users and items are in seed.js)
-- =====================================================================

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

INSERT INTO match_weights (factor, weight) VALUES
    ('visual',     0.300),
    ('text',       0.250),
    ('place_time', 0.200),
    ('ocr',        0.150),
    ('attributes', 0.100)
ON CONFLICT (factor) DO NOTHING;

INSERT INTO badges (name, description, icon, points_required, returns_required) VALUES
    ('First Return',    'Returned your first item to its owner',  'medal',  0, 1),
    ('Super Sherlock',  'Returned 5 items to their owners',       'award',  0, 5),
    ('Legend Sherlock', 'Returned 10 items to their owners',      'crown',  0, 10)
ON CONFLICT (name) DO NOTHING;

COMMIT;
