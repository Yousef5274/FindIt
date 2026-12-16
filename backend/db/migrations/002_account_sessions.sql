-- =====================================================================
-- FindIt migration 002 - Account Service sessions (step 3)
-- Adds users.session_version: every token carries it, and logging out
-- (FR 1.3) or deleting the account (FR 2.4) increases it, so old tokens
-- stop working at once.
-- Safe to run more than once.
-- =====================================================================
BEGIN;

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS session_version integer NOT NULL DEFAULT 0;

COMMIT;
