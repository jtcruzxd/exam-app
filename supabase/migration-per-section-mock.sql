-- Migration: per-section mock mode + configurable exam duration

-- 1. Per-section mock mode (overrides global setting when set)
alter table sections add column if not exists mock_exam_mode boolean not null default false;

-- 2. Per-section exam duration in minutes (null = use global default)
alter table sections add column if not exists exam_duration_minutes int;

-- 3. Global default exam duration (stored in settings)
alter table settings add column if not exists exam_duration_minutes int not null default 65;
