-- Jerry ModX Multi-Panel License Key Management System
-- Run this SQL in the Supabase SQL Editor.
-- All tables use UUID primary keys, timestamptz dates, and Row Level Security enabled with NO public policies.

create extension if not exists pgcrypto;

-- 1. Multi-Panel Core Tables
create table if not exists panels (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text unique not null,
  logo_url text,
  accent_color text not null default '#00f3ff',
  status text not null default 'active' check (status in ('active', 'disabled')),
  is_default boolean not null default false,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists staff (
  id uuid primary key default gen_random_uuid(),
  username text unique not null,
  display_name text,
  password_hash text not null,
  role text not null check (role in ('owner', 'admin')),
  status text not null default 'active' check (status in ('active', 'blocked')),
  allowed_products text[] not null default '{}',
  device_id text,
  note text,
  created_by text,
  created_at timestamptz not null default now()
);

create table if not exists panel_memberships (
  id uuid primary key default gen_random_uuid(),
  panel_id uuid not null references panels(id) on delete cascade,
  staff_id uuid not null references staff(id) on delete cascade,
  created_by text,
  created_at timestamptz not null default now(),
  unique (panel_id, staff_id)
);

-- 2. Resellers & Products (Panel-scoped)
create table if not exists resellers (
  id uuid primary key default gen_random_uuid(),
  panel_id uuid not null references panels(id) on delete cascade,
  username text not null,
  password_hash text not null,
  email text,
  credits integer not null default 0,
  max_days integer not null default 30,
  allowed_products text[] not null default '{}',
  device_id text,
  status text not null default 'active' check (status in ('active', 'blocked')),
  note text,
  created_by text,
  created_at timestamptz not null default now(),
  unique (panel_id, username)
);

create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  panel_id uuid not null references panels(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  unique (panel_id, name)
);

-- 3. License Keys (Panel-scoped)
create table if not exists keys (
  id uuid primary key default gen_random_uuid(),
  panel_id uuid not null references panels(id) on delete cascade,
  key text unique not null,
  product text not null,
  days numeric not null default 1,
  expires_at timestamptz null,
  devices_allowed integer not null default 1,
  hwids text[] not null default '{}',
  reset_count integer not null default 0,
  last_reset_date date,
  paused boolean not null default false,
  note text,
  owner_type text not null check (owner_type in ('staff', 'reseller', 'system')),
  owner_name text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

-- 4. Public Free Key Sessions & Cooldowns
create table if not exists free_sessions (
  id uuid primary key default gen_random_uuid(),
  panel_id uuid not null references panels(id) on delete cascade,
  product text not null,
  status text not null default 'pending' check (status in ('pending', 'verified', 'completed')),
  ip_hash text not null,
  generated_key text,
  created_at timestamptz not null default now()
);

create table if not exists cooldowns (
  ip_hash text primary key,
  last_claim_at timestamptz not null default now()
);

-- 5. Audit Activity Logs
create table if not exists activity_logs (
  id uuid primary key default gen_random_uuid(),
  panel_id uuid references panels(id) on delete cascade,
  actor text not null,
  actor_role text not null,
  action text not null,
  detail text not null,
  created_at timestamptz not null default now()
);

-- 6. Sketchware / Android App Configurations & Hosted Resources
create table if not exists app_configs (
  id uuid primary key default gen_random_uuid(),
  panel_id uuid not null references panels(id) on delete cascade,
  app_name text not null,
  package_name text not null,
  product text not null,
  app_version text not null default '1.0.0',
  icon_url text,
  resource_base_url text,
  strict_app_binding boolean not null default false,
  enabled boolean not null default true,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists resources (
  id uuid primary key default gen_random_uuid(),
  panel_id uuid not null references panels(id) on delete cascade,
  title text not null,
  slug text not null,
  resource_type text not null check (resource_type in ('HTML', 'CSS', 'JS', 'JSON', 'image')),
  current_version integer not null default 1,
  allow_js boolean not null default false,
  enabled boolean not null default true,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (panel_id, slug)
);

create table if not exists resource_versions (
  id uuid primary key default gen_random_uuid(),
  resource_id uuid not null references resources(id) on delete cascade,
  panel_id uuid not null references panels(id) on delete cascade,
  version integer not null,
  content text,
  storage_path text,
  mime_type text not null default 'text/html',
  created_by text,
  created_at timestamptz not null default now(),
  unique (resource_id, version)
);

-- 7. Panel-Specific Settings
create table if not exists panel_settings (
  panel_id uuid primary key references panels(id) on delete cascade,
  strict_app_binding boolean not null default false,
  telegram_enabled boolean not null default false,
  telegram_chat_id text,
  telegram_notify_new_key boolean not null default false,
  telegram_notify_reset boolean not null default false,
  credit_cost_rules jsonb not null default '{"default": 1, "tiers": []}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 8. Indexes
create index if not exists idx_keys_key on keys (key);
create index if not exists idx_keys_owner_name on keys (owner_name);
create index if not exists idx_keys_product on keys (product);
create index if not exists idx_keys_panel_id on keys (panel_id);
create index if not exists idx_resellers_panel_id on resellers (panel_id);
create index if not exists idx_products_panel_id on products (panel_id);
create index if not exists idx_app_configs_panel_id on app_configs (panel_id);
create index if not exists idx_resources_panel_id on resources (panel_id);
create index if not exists idx_activity_logs_panel_id on activity_logs (panel_id);
create index if not exists idx_panel_memberships_staff on panel_memberships (staff_id);

-- 9. Default Panel & Migration Guard (ensures single-panel records migrate cleanly to default panel)
insert into panels (name, slug, accent_color, status, is_default, created_by)
select 'Jerry ModX Primary', 'default', '#00f3ff', 'active', true, 'system'
where not exists (select 1 from panels where is_default = true);

insert into panel_settings (panel_id)
select id from panels where is_default = true
on conflict (panel_id) do nothing;

-- 10. Row Level Security (Enabled on ALL tables with zero public policies; service role bypasses RLS)
alter table panels enable row level security;
alter table staff enable row level security;
alter table panel_memberships enable row level security;
alter table resellers enable row level security;
alter table products enable row level security;
alter table keys enable row level security;
alter table free_sessions enable row level security;
alter table cooldowns enable row level security;
alter table activity_logs enable row level security;
alter table app_configs enable row level security;
alter table resources enable row level security;
alter table resource_versions enable row level security;
alter table panel_settings enable row level security;
