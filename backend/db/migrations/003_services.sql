-- =====================================================================
-- FindIt migration 003 - columns used by the Image, Claim and Desk services (step 5)
--   report_images.phash           visual fingerprint for matching (FR 11.2)
--   report_images.dominant_color  suggested colour (FR 9.3)
--   report_images.quality_note    result of the blur / low-light check (FR 9.1)
--   claims.answer_similarity      how close the answer is to the hidden detail (FR 12.2)
--   handovers.meeting_point       the safe zone or desk chosen (FR 13.1)
-- Safe to run more than once.
-- =====================================================================
BEGIN;

ALTER TABLE report_images ADD COLUMN IF NOT EXISTS phash varchar(16);
ALTER TABLE report_images ADD COLUMN IF NOT EXISTS dominant_color varchar(7);
ALTER TABLE report_images ADD COLUMN IF NOT EXISTS quality_note varchar(200);

ALTER TABLE claims ADD COLUMN IF NOT EXISTS answer_similarity numeric(4,3);

ALTER TABLE handovers ADD COLUMN IF NOT EXISTS meeting_point varchar(150);

CREATE INDEX IF NOT EXISTS idx_handover_owner  ON handovers (owner_id);
CREATE INDEX IF NOT EXISTS idx_handover_finder ON handovers (finder_id);
CREATE INDEX IF NOT EXISTS idx_disposal_status ON disposal_requests (status);

COMMIT;
