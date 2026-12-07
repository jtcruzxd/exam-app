-- Migration: mock exam mode toggle
alter table settings add column if not exists mock_exam_mode boolean not null default false;
