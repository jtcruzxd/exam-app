-- Mark attempts that were auto-submitted due to violations (vs timeout/manual)
alter table exam_attempts add column if not exists violation_submitted boolean not null default false;

-- Store the student's in-progress answers so they survive a violation auto-submit
-- and can be restored when the admin resumes them.
-- JSONB matches the same { question_id: answer } shape used in results.answers
alter table exam_attempts add column if not exists saved_answers jsonb not null default '{}';
