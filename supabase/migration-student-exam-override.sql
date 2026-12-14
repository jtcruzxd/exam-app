-- ============================================================
--  MIGRATION: Per-student exam override
--  Allows an admin to assign a specific exam to a single student,
--  bypassing the section-level assignment.
--  Run this in your Supabase SQL Editor.
-- ============================================================

ALTER TABLE app_users
  ADD COLUMN IF NOT EXISTS override_exam_id uuid REFERENCES exams(id) ON DELETE SET NULL;

-- Done.
