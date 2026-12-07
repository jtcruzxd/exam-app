-- Migration: server-backed exam timer
-- One attempt row per student per exam, created when the student first opens the exam.
-- The 65-minute countdown is measured from started_at, so refreshing or re-logging-in
-- does not reset the clock.
create table if not exists exam_attempts (
  student_id uuid not null references app_users(id) on delete cascade,
  exam_id    uuid not null references exams(id) on delete cascade,
  section_id uuid not null references sections(id) on delete cascade,
  started_at timestamptz not null default now(),
  primary key (student_id, exam_id)
);

create index if not exists idx_exam_attempts_student on exam_attempts(student_id);
