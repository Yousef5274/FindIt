-- =====================================================================
-- FindIt migration 005 - student ID and "Forgot password"
-- A student resets a forgotten password on the sign-in page with their
-- university email + student ID. 5 wrong tries lock the reset for 15 minutes
-- (a separate counter from sign-in, FR 1.4 stays as it is).
-- Safe to run more than once.
-- =====================================================================
BEGIN;

ALTER TABLE users ADD COLUMN IF NOT EXISTS student_id         varchar(20);
ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_failed_count integer NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_locked_until timestamptz;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_reset_failed_count_check') THEN
        ALTER TABLE users ADD CONSTRAINT users_reset_failed_count_check CHECK (reset_failed_count >= 0);
    END IF;
END $$;

-- one account per student ID
CREATE UNIQUE INDEX IF NOT EXISTS users_student_id_key ON users (student_id) WHERE student_id IS NOT NULL;

COMMIT;
