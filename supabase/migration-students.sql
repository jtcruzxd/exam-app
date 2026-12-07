-- Migration: student accounts
-- 1. Allow 'student' role on app_users
alter table app_users drop constraint if exists app_users_role_check;
alter table app_users
  add constraint app_users_role_check check (role in ('admin', 'examiner', 'student'));

-- 2. Student profile columns on app_users
alter table app_users add column if not exists full_name text;
alter table app_users add column if not exists section_id uuid references sections(id) on delete set null;

-- 3. Link results to the student who submitted (null for legacy anonymous rows)
alter table results add column if not exists student_id uuid references app_users(id) on delete set null;

-- 4. One attempt per student per exam
create unique index if not exists uq_results_student_exam on results(student_id, exam_id);

-- 5. Fast lookup for "has this student already taken the exam"
create index if not exists idx_results_student_id on results(student_id);
