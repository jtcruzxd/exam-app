-- ============================================================
--  MIGRATION: Exam Schedule + Retaker Support
--  Run this in your Supabase SQL Editor.
-- ============================================================

-- 1. Add schedule columns to section_exam
ALTER TABLE section_exam
  ADD COLUMN IF NOT EXISTS scheduled_open_at  timestamptz,
  ADD COLUMN IF NOT EXISTS scheduled_close_at timestamptz;

-- 2. Add retaker flag to results so an individual student can be
--    allowed to retake without touching the schedule.
ALTER TABLE results
  ADD COLUMN IF NOT EXISTS allow_retake boolean NOT NULL DEFAULT false;

-- Done.
