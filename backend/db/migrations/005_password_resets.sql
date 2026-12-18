-- =====================================================================
-- FindIt migration 005 - "Forgot password" reset codes
-- A reset code is 6 digits, valid 15 minutes, dead after 5 wrong tries.
-- It reaches the student by email (when an email provider is set up) or is
-- created at the security desk by a guard / supervisor after an ID check.
-- Only an HMAC of the code is stored, never the code itself.
-- Safe to run more than once.
-- =====================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS password_resets (
    id          uuid         NOT NULL DEFAULT gen_random_uuid(),
    user_id     uuid         NOT NULL,
    code_hash   text         NOT NULL,
    channel     varchar(10)  NOT NULL,                -- 'email' or 'desk'
    issued_by   uuid,                                 -- the guard / supervisor (desk codes)
    attempts    integer      NOT NULL DEFAULT 0,      -- wrong tries so far
    expires_at  timestamptz  NOT NULL,
    used_at     timestamptz,
    created_at  timestamptz  NOT NULL DEFAULT now(),

    CONSTRAINT password_resets_pkey PRIMARY KEY (id),
    CONSTRAINT password_resets_user_fkey FOREIGN KEY (user_id)
        REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT password_resets_issued_by_fkey FOREIGN KEY (issued_by)
        REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT password_resets_channel_check CHECK (channel IN ('email', 'desk')),
    CONSTRAINT password_resets_attempts_check CHECK (attempts >= 0)
);

CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets (user_id, created_at DESC);

-- no policies: Supabase's public REST API cannot read the codes
ALTER TABLE password_resets ENABLE ROW LEVEL SECURITY;

COMMIT;
