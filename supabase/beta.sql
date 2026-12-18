-- Teacher's Pet: Konten, Tarife und KI-Kontingent (Beta). Einmal im SQL-Editor von Supabase ausführen.
-- Ändert nichts an notenmanager_data (verschlüsselte Daten) und darf mehrfach ausgeführt werden.

-- Schulen (für spätere Schullizenzen; jetzt nur vorbereitet)
create table if not exists public.tp_schools (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  seats int,                      -- gekaufte Plätze
  valid_until date,
  note text,
  created_at timestamptz not null default now()
);

-- Tarife: welches Modell, wie viele Materialien je Zeitraum. Werte für Plus/Pro/Schule sind vorläufig.
create table if not exists public.tp_plans (
  id text primary key,            -- beta | free | plus | pro | school
  label text not null,
  model text not null check (model in ('haiku', 'sonnet')),
  period text not null check (period in ('week', 'month')),
  quota int not null              -- Materialien je Zeitraum
);
insert into public.tp_plans (id, label, model, period, quota) values
  ('beta',   'Beta',   'sonnet', 'week',  15),
  ('free',   'Gratis', 'haiku',  'month', 10),
  ('plus',   'Plus',   'sonnet', 'month', 40),
  ('pro',    'Pro',    'sonnet', 'month', 150),
  ('school', 'Schule', 'sonnet', 'month', 60)
on conflict (id) do nothing;

-- Ein Konto je Lehrkraft. model/quota leer = Wert des Tarifs.
create table if not exists public.tp_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  plan text not null default 'beta' references public.tp_plans(id),
  model text check (model in ('haiku', 'sonnet')),
  quota int,
  school_id uuid references public.tp_schools(id) on delete set null,
  is_admin boolean not null default false,   -- kein Limit (Stan)
  ai_enabled boolean not null default true,
  valid_until date,               -- danach keine KI über Teacher's Pet mehr
  paid_until date,                -- bezahlt bis (Rechnung)
  note text,
  created_at timestamptz not null default now()
);

-- Jeder KI-Aufruf. Ein Material (job) kann mehrere Aufrufe haben (z. B. Grafik nachbessern), es zählt einmal.
create table if not exists public.tp_ai_usage (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  job text not null,
  model text not null,
  status text not null default 'started',   -- started | ok | failed
  input_tokens int, output_tokens int, cache_read_tokens int, cache_write_tokens int,
  created_at timestamptz not null default now()
);
create index if not exists tp_ai_usage_user_time on public.tp_ai_usage (user_id, created_at);

-- Zugriff: Lehrkräfte sehen nur ihr eigenes Konto, ändern können sie nichts. Der KI-Server nutzt den Service-Schlüssel.
alter table public.tp_schools enable row level security;
alter table public.tp_plans enable row level security;
alter table public.tp_accounts enable row level security;
alter table public.tp_ai_usage enable row level security;
drop policy if exists "Eigenes Konto lesen" on public.tp_accounts;
create policy "Eigenes Konto lesen" on public.tp_accounts for select using (auth.uid() = user_id);
drop policy if exists "Tarife lesen" on public.tp_plans;
create policy "Tarife lesen" on public.tp_plans for select using (true);
grant select on public.tp_accounts, public.tp_plans to authenticated;

-- Neue Anmeldung (Einladung) bekommt automatisch ein Konto im Tarif Beta
create or replace function public.tp_on_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.tp_accounts (user_id, email) values (new.id, new.email) on conflict (user_id) do nothing;
  return new;
end $$;
drop trigger if exists tp_on_new_user on auth.users;
create trigger tp_on_new_user after insert on auth.users for each row execute function public.tp_on_new_user();

-- Konten, die es schon vor diesem Skript gab (Stans eigenes): als Admin ohne Limit anlegen
insert into public.tp_accounts (user_id, email, plan, is_admin)
select id, email, 'pro', true from auth.users
on conflict (user_id) do nothing;

-- Stand des Kontingents: Tarif, Modell, verbraucht/erlaubt im laufenden Zeitraum (Woche ab Montag, Monat ab dem 1., deutsche Zeit)
create or replace function public.tp_quota(p_user uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare
  a public.tp_accounts; p public.tp_plans; v_start timestamptz; v_used int; v_limit int;
begin
  select * into a from public.tp_accounts where user_id = p_user;
  if not found then return json_build_object('account', false); end if;
  select * into p from public.tp_plans where id = a.plan;
  v_start := (date_trunc(p.period, now() at time zone 'Europe/Berlin')) at time zone 'Europe/Berlin';
  select count(distinct job) into v_used from public.tp_ai_usage
    where user_id = p_user and created_at >= v_start and status = 'ok';
  v_limit := case when a.is_admin then null else coalesce(a.quota, p.quota) end;
  return json_build_object(
    'account', true, 'plan', a.plan, 'planLabel', p.label, 'model', coalesce(a.model, p.model),
    'period', p.period, 'since', v_start, 'used', v_used, 'limit', v_limit, 'admin', a.is_admin,
    'enabled', a.ai_enabled and (a.valid_until is null or a.valid_until >= (now() at time zone 'Europe/Berlin')::date)
  );
end $$;

-- Für die App: eigenes Kontingent abfragen
create or replace function public.tp_my_quota() returns json
language sql stable security definer set search_path = public as $$ select public.tp_quota(auth.uid()) $$;
revoke all on function public.tp_quota(uuid) from public, anon, authenticated;
revoke all on function public.tp_my_quota() from public, anon;
grant execute on function public.tp_my_quota() to authenticated;

-- Für Stan im SQL-Editor: Tarif setzen, z. B.  select tp_set_plan('kollegin@schule.de', 'beta', 'haiku', 20);
create or replace function public.tp_set_plan(p_email text, p_plan text, p_model text default null, p_quota int default null)
returns json language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  select id into v_id from auth.users where lower(email) = lower(p_email);
  if v_id is null then raise exception 'Kein Konto mit der E-Mail %', p_email; end if;
  insert into public.tp_accounts (user_id, email, plan, model, quota) values (v_id, p_email, p_plan, p_model, p_quota)
  on conflict (user_id) do update set plan = excluded.plan, model = excluded.model, quota = excluded.quota;
  return public.tp_quota(v_id);
end $$;
revoke all on function public.tp_set_plan(text, text, text, int) from public, anon, authenticated;

-- Übersicht für Stan: wer hat wie viel verbraucht (laufender Zeitraum)
create or replace view public.tp_overview with (security_invoker = true) as
select a.email, a.plan, coalesce(a.model, p.model) as model, a.is_admin,
       (public.tp_quota(a.user_id) ->> 'used')::int as used,
       (public.tp_quota(a.user_id) ->> 'limit')::int as "limit",
       a.valid_until, a.paid_until, a.note
from public.tp_accounts a join public.tp_plans p on p.id = a.plan;
revoke all on public.tp_overview from anon, authenticated;

-- Der KI-Server (Service-Schlüssel) darf zählen und das Kontingent lesen
grant select, insert, update on public.tp_ai_usage to service_role;
grant usage, select on sequence public.tp_ai_usage_id_seq to service_role;
grant select on public.tp_accounts, public.tp_plans, public.tp_schools to service_role;
grant execute on function public.tp_quota(uuid) to service_role;
