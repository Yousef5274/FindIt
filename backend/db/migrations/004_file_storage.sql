-- =====================================================================
-- FindIt migration 004 - uploaded files are kept in the database
-- Hosting disks are temporary (Vercel functions keep nothing between requests), so
-- photos and dispute evidence are stored here instead of in backend/uploads.
--   area 'public'    processed photos everyone may see (blurred if needed, FR 10.1)
--   area 'original'  unblurred originals, security staff only (FR 10.3)
--   area 'evidence'  dispute evidence, claimant + supervisors only (FR 17.2)
-- Safe to run more than once.
-- =====================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS stored_files (
    area        varchar(20)   NOT NULL,
    name        varchar(100)  NOT NULL,
    mime_type   varchar(60)   NOT NULL,
    size_bytes  integer       NOT NULL,
    data        bytea         NOT NULL,
    created_at  timestamptz   NOT NULL DEFAULT now(),

    CONSTRAINT stored_files_pkey PRIMARY KEY (area, name),
    CONSTRAINT stored_files_area_check CHECK (area IN ('public', 'original', 'evidence'))
);

-- no policies: Supabase's public REST API cannot read the files
ALTER TABLE stored_files ENABLE ROW LEVEL SECURITY;

COMMIT;
