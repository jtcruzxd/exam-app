-- Migration: track tab-switch/blur violations per exam attempt
alter table exam_attempts add column if not exists violations int not null default 0;
