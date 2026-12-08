-- Base de datos de Orion Invest en ORION NOVA CLOUD (servidor propio).
-- Mismas tablas que en Supabase, pero los usuarios viven en invest.users (no en auth.users).
-- Docker la ejecuta sola la primera vez que se crea la base (docker-compose.yml).
create schema if not exists invest;

-- Usuarios del servidor propio (la contraseña se guarda solo como hash PBKDF2)
create table if not exists invest.users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email)),
  nombre text,
  clave_hash text not null,
  clave_version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Usuarios autorizados para operar (se agregan con server/usuario.ts; no hay auto-registro)
create table if not exists invest.allowed_users (
  user_id uuid primary key references invest.users(id) on delete cascade,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists invest.watchlist (
  id bigint generated always as identity primary key,
  user_id uuid not null references invest.users(id) on delete cascade,
  symbol text not null check (symbol ~ '^[A-Z0-9.]{1,10}(/[A-Z]{3,4})?$'),
  created_at timestamptz not null default now(),
  unique (user_id, symbol)
);

create table if not exists invest.order_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references invest.users(id),
  broker_order_id text,
  environment text not null check (environment in ('paper','live')),
  symbol text not null,
  side text not null check (side in ('buy','sell')),
  order_type text not null,
  qty numeric,
  notional numeric,
  limit_price numeric,
  estimated_usd numeric not null,
  status text not null,
  error text,
  created_at timestamptz not null default now()
);
create index if not exists order_log_user_day on invest.order_log (user_id, created_at desc);
create index if not exists order_log_broker_id on invest.order_log (broker_order_id);

-- NOVA: perfil del inversionista
create table if not exists invest.nova_profile (
  user_id uuid primary key references invest.users(id) on delete cascade,
  goal text check (goal in ('dividendos', 'crecimiento', 'equilibrio', 'preservar')),
  horizon text check (horizon in ('corto', 'medio', 'largo')),
  risk text check (risk in ('bajo', 'medio', 'alto')),
  monthly_cop numeric check (monthly_cop >= 0),
  notes text check (char_length(notes) <= 1000),
  updated_at timestamptz not null default now()
);

-- NOVA: mensajes por día
create table if not exists invest.nova_usage (
  user_id uuid not null references invest.users(id) on delete cascade,
  day date not null,
  count int not null default 0,
  primary key (user_id, day)
);

-- NOVA: lo que aprendió del mercado
create table if not exists invest.nova_brain (
  id text primary key,
  trained_at timestamptz not null default now(),
  data jsonb not null
);

-- NOVA: predicciones en vivo (prueba y error)
create table if not exists invest.nova_predictions (
  id bigint generated always as identity primary key,
  symbol text not null,
  made_on date not null,
  price numeric not null,
  state text not null,
  expected_pct numeric not null,
  due_on date not null,
  outcome_pct numeric,
  correct boolean,
  resolved_at timestamptz,
  unique (symbol, made_on)
);
create index if not exists nova_predictions_due on invest.nova_predictions (due_on) where resolved_at is null;
