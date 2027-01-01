-- Teacher's Pet: Konten, Tarife, Zugangscodes und KI-Kontingent. Im SQL-Editor von Supabase ausführen.
-- Ändert nichts an notenmanager_data (verschlüsselte Daten) und darf mehrfach ausgeführt werden.
--
-- Jeder Tarif hat ein Standardmodell und je ein Kontingent für Haiku und Sonnet. Anspruchsvolle Aufträge
-- (Klassenarbeit, Stundenplanung) laufen über Sonnet, alles andere über das Standardmodell. Ist Sonnet aufgebraucht,
-- weicht der Server auf Haiku aus. Lehrkräfte erstellen ihr Konto selbst mit einem Zugangscode, der den Tarif festlegt.

-- Schulen (für spätere Schullizenzen; jetzt nur vorbereitet)
create table if not exists public.tp_schools (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  seats int,                      -- gekaufte Plätze
  valid_until date,
  note text,
  created_at timestamptz not null default now()
);

-- Tarife. Kontingent 0 = Modell nicht enthalten. Werte außer Beta sind vorläufig.
create table if not exists public.tp_plans (
  id text primary key,
  label text not null,
  model text not null check (model in ('haiku', 'sonnet')),   -- Standardmodell für einfache Aufträge
  period text not null check (period in ('week', 'month')),
  haiku_quota int not null default 0,
  sonnet_quota int not null default 0
);
alter table public.tp_plans add column if not exists haiku_quota int not null default 0;
alter table public.tp_plans add column if not exists sonnet_quota int not null default 0;
insert into public.tp_plans (id, label, model, period, haiku_quota, sonnet_quota) values
  ('none',        'Ohne KI',     'haiku',  'month', 0,   0),
  ('beta_haiku',  'Beta Haiku',  'haiku',  'week',  20,  5),
  ('beta_sonnet', 'Beta Sonnet', 'sonnet', 'week',  10,  15),
  ('free',        'Gratis',      'haiku',  'month', 10,  0),
  ('plus',        'Plus',        'haiku',  'month', 60,  20),
  ('pro',         'Pro',         'sonnet', 'month', 100, 100),
  ('school',      'Schule',      'haiku',  'month', 60,  20)
on conflict (id) do nothing;

-- Ein Konto je Lehrkraft. haiku_quota/sonnet_quota leer = Wert des Tarifs.
create table if not exists public.tp_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  plan text not null default 'none' references public.tp_plans(id),
  haiku_quota int,
  sonnet_quota int,
  access_code text,               -- mit diesem Code erstellt bzw. freigeschaltet
  school_id uuid references public.tp_schools(id) on delete set null,
  is_admin boolean not null default false,   -- kein Limit (Stan)
  ai_enabled boolean not null default true,
  valid_until date,               -- danach keine KI über Teacher's Pet mehr
  paid_until date,                -- bezahlt bis (Rechnung)
  note text,
  created_at timestamptz not null default now()
);
alter table public.tp_accounts add column if not exists haiku_quota int;
alter table public.tp_accounts add column if not exists sonnet_quota int;
alter table public.tp_accounts add column if not exists access_code text;
alter table public.tp_accounts alter column plan set default 'none';

-- Zugangscodes, die Stan verteilt. Ein Code legt den Tarif fest und gilt für max_uses Konten.
create table if not exists public.tp_codes (
  code text primary key,
  plan text not null references public.tp_plans(id),
  max_uses int not null default 1,
  uses int not null default 0,
  valid_until date,
  school_id uuid references public.tp_schools(id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);

-- Jeder KI-Aufruf. Ein Material (job) kann mehrere Aufrufe haben (z. B. Grafik nachbessern), es zählt einmal.
create table if not exists public.tp_ai_usage (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  job text not null,
  tier text not null default 'sonnet' check (tier in ('haiku', 'sonnet')),
  model text not null,
  status text not null default 'started',   -- started | ok | failed
  input_tokens int, output_tokens int, cache_read_tokens int, cache_write_tokens int,
  created_at timestamptz not null default now()
);
alter table public.tp_ai_usage add column if not exists tier text not null default 'sonnet';
-- Ganze Stundenplanung = mehrere Materialien (vom KI-Server gesetzt, siehe JOB_UNITS)
alter table public.tp_ai_usage add column if not exists units int not null default 1;
create index if not exists tp_ai_usage_user_time on public.tp_ai_usage (user_id, created_at);

-- Zugriff: Lehrkräfte sehen nur ihr eigenes Konto, ändern können sie nichts. Der KI-Server nutzt den Service-Schlüssel.
alter table public.tp_schools enable row level security;
alter table public.tp_plans enable row level security;
alter table public.tp_accounts enable row level security;
alter table public.tp_codes enable row level security;
alter table public.tp_ai_usage enable row level security;
drop policy if exists "Eigenes Konto lesen" on public.tp_accounts;
create policy "Eigenes Konto lesen" on public.tp_accounts for select using (auth.uid() = user_id);
drop policy if exists "Tarife lesen" on public.tp_plans;
create policy "Tarife lesen" on public.tp_plans for select using (true);
grant select on public.tp_accounts, public.tp_plans to authenticated;
revoke all on public.tp_codes from anon, authenticated;

-- Neues Konto (selbst erstellt oder eingeladen) startet ohne KI, bis ein Zugangscode eingelöst ist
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

-- Stand des Kontingents: Tarif, Standardmodell, je Modell verbraucht/erlaubt im laufenden Zeitraum
-- (Woche ab Montag, Monat ab dem 1., deutsche Zeit). limit null = ohne Limit (Admin).
create or replace function public.tp_quota(p_user uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare
  a public.tp_accounts; p public.tp_plans; v_start timestamptz; v_h int; v_s int;
begin
  select * into a from public.tp_accounts where user_id = p_user;
  if not found then return json_build_object('account', false); end if;
  select * into p from public.tp_plans where id = a.plan;
  v_start := (date_trunc(p.period, now() at time zone 'Europe/Berlin')) at time zone 'Europe/Berlin';
  -- je Auftrag einmal, gewichtet mit units (ganze Stundenplanung zählt mehrfach)
  select coalesce(sum(u) filter (where t = 'haiku'), 0), coalesce(sum(u) filter (where t = 'sonnet'), 0) into v_h, v_s
    from (select job, min(tier) as t, max(units) as u from public.tp_ai_usage
          where user_id = p_user and created_at >= v_start and status = 'ok' group by job) j;
  return json_build_object(
    'account', true, 'plan', a.plan, 'planLabel', p.label, 'model', p.model,
    'period', p.period, 'since', v_start, 'admin', a.is_admin,
    'haiku', json_build_object('used', v_h, 'limit', case when a.is_admin then null else coalesce(a.haiku_quota, p.haiku_quota) end),
    'sonnet', json_build_object('used', v_s, 'limit', case when a.is_admin then null else coalesce(a.sonnet_quota, p.sonnet_quota) end),
    'enabled', a.ai_enabled and (a.valid_until is null or a.valid_until >= (now() at time zone 'Europe/Berlin')::date)
  );
end $$;

-- Für die App: eigenes Kontingent abfragen
create or replace function public.tp_my_quota() returns json
language sql stable security definer set search_path = public as $$ select public.tp_quota(auth.uid()) $$;
revoke all on function public.tp_quota(uuid) from public, anon, authenticated;
revoke all on function public.tp_my_quota() from public, anon;
grant execute on function public.tp_my_quota() to authenticated;

-- Für die App vor dem Erstellen eines Kontos: ist der Code gültig? Gibt nur den Namen des Tarifs zurück.
create or replace function public.tp_check_code(p_code text) returns text
language sql stable security definer set search_path = public as $$
  select p.label from public.tp_codes c join public.tp_plans p on p.id = c.plan
  where c.code = upper(trim(p_code)) and c.uses < c.max_uses
    and (c.valid_until is null or c.valid_until >= (now() at time zone 'Europe/Berlin')::date)
$$;
revoke all on function public.tp_check_code(text) from public;
grant execute on function public.tp_check_code(text) to anon, authenticated;

-- Für die App nach der Anmeldung: Code einlösen, Tarif setzen
create or replace function public.tp_redeem_code(p_code text) returns json
language plpgsql security definer set search_path = public as $$
declare c public.tp_codes; v_code text := upper(trim(p_code));
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet'; end if;
  select * into c from public.tp_codes where code = v_code for update;
  if not found or c.uses >= c.max_uses or (c.valid_until is not null and c.valid_until < (now() at time zone 'Europe/Berlin')::date) then
    if exists (select 1 from public.tp_accounts where user_id = auth.uid() and access_code = v_code) then
      return public.tp_quota(auth.uid());   -- schon mit diesem Code freigeschaltet
    end if;
    raise exception 'Zugangscode ungültig oder schon verbraucht';
  end if;
  insert into public.tp_accounts (user_id, email) select id, email from auth.users where id = auth.uid() on conflict (user_id) do nothing;
  update public.tp_accounts set plan = c.plan, access_code = v_code, school_id = coalesce(c.school_id, school_id),
    haiku_quota = null, sonnet_quota = null
    where user_id = auth.uid() and not is_admin;
  update public.tp_codes set uses = uses + 1 where code = v_code;
  return public.tp_quota(auth.uid());
end $$;
revoke all on function public.tp_redeem_code(text) from public, anon;
grant execute on function public.tp_redeem_code(text) to authenticated;

-- Für Stan im SQL-Editor: Zugangscodes erzeugen, z. B.  select * from tp_make_codes('beta_haiku', 3);
-- Ein Code pro Lehrkraft (max_uses 1) oder einer für mehrere (z. B. eine Fachschaft: max_uses 5).
create or replace function public.tp_make_codes(p_plan text, p_count int default 1, p_max_uses int default 1, p_note text default null)
returns table (code text, plan text, max_uses int)
language plpgsql security definer set search_path = public as $$
declare v_code text; i int; chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if not exists (select 1 from public.tp_plans where id = p_plan) then raise exception 'Unbekannter Tarif %', p_plan; end if;
  for i in 1..greatest(1, p_count) loop
    loop
      v_code := 'TP-' || (select string_agg(substr(chars, 1 + floor(random() * length(chars))::int, 1), '') from generate_series(1, 4))
             || '-' || (select string_agg(substr(chars, 1 + floor(random() * length(chars))::int, 1), '') from generate_series(1, 4));
      exit when not exists (select 1 from public.tp_codes c where c.code = v_code);
    end loop;
    insert into public.tp_codes (code, plan, max_uses, note) values (v_code, p_plan, greatest(1, p_max_uses), p_note);
    code := v_code; plan := p_plan; max_uses := greatest(1, p_max_uses);
    return next;
  end loop;
end $$;
revoke all on function public.tp_make_codes(text, int, int, text) from public, anon, authenticated;

-- Für Stan im SQL-Editor: Tarif direkt setzen, z. B.  select tp_set_plan('kollegin@schule.de', 'beta_haiku');
-- Optional eigene Kontingente: select tp_set_plan('kollegin@schule.de', 'beta_haiku', 25, 8);
create or replace function public.tp_set_plan(p_email text, p_plan text, p_haiku int default null, p_sonnet int default null)
returns json language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  select id into v_id from auth.users where lower(email) = lower(p_email);
  if v_id is null then raise exception 'Kein Konto mit der E-Mail %', p_email; end if;
  insert into public.tp_accounts (user_id, email, plan, haiku_quota, sonnet_quota) values (v_id, p_email, p_plan, p_haiku, p_sonnet)
  on conflict (user_id) do update set plan = excluded.plan, haiku_quota = excluded.haiku_quota, sonnet_quota = excluded.sonnet_quota;
  return public.tp_quota(v_id);
end $$;
drop function if exists public.tp_set_plan(text, text, text, int);
revoke all on function public.tp_set_plan(text, text, int, int) from public, anon, authenticated;

-- Übersicht für Stan: wer hat wie viel verbraucht (laufender Zeitraum)
drop view if exists public.tp_overview;
create view public.tp_overview with (security_invoker = true) as
select a.email, a.plan, a.is_admin,
       (q ->> 'haiku')::json ->> 'used' as haiku_used, (q ->> 'haiku')::json ->> 'limit' as haiku_limit,
       (q ->> 'sonnet')::json ->> 'used' as sonnet_used, (q ->> 'sonnet')::json ->> 'limit' as sonnet_limit,
       a.access_code, a.valid_until, a.paid_until, a.note, a.created_at
from public.tp_accounts a, lateral (select public.tp_quota(a.user_id) as q) x
order by a.created_at;
revoke all on public.tp_overview from anon, authenticated;

-- Übersicht der Codes: select * from tp_codes order by created_at;

-- Der KI-Server (Service-Schlüssel) darf zählen und das Kontingent lesen
grant select, insert, update on public.tp_ai_usage to service_role;
grant usage, select on sequence public.tp_ai_usage_id_seq to service_role;
grant select on public.tp_accounts, public.tp_plans, public.tp_schools to service_role;
grant execute on function public.tp_quota(uuid) to service_role;

-- Wiederherstellungs-Code fürs Daten-Passwort: das Daten-Passwort liegt hier nur verschlüsselt mit einem zufälligen Code
-- (100 Bit, AES-256-GCM/PBKDF2 wie die Daten), den nur die Lehrkraft hat. Ohne den Code kann niemand etwas damit anfangen.
create table if not exists public.tp_key_backup (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.tp_key_backup enable row level security;
drop policy if exists "Eigene Sicherung" on public.tp_key_backup;
create policy "Eigene Sicherung" on public.tp_key_backup for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, update, delete on public.tp_key_backup to authenticated;

-- Bilder der Lehrkraft (pictures.js): je Bild eine Zeile, verschlüsselt wie die Daten (AES-256-GCM, nur die Lehrkraft hat das
-- Daten-Passwort). Höchstens 2 MB je Bild.
create table if not exists public.tp_pictures (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null check (length(id) <= 80),
  data jsonb not null check (octet_length(data::text) <= 2000000),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.tp_pictures enable row level security;
drop policy if exists "Eigene Bilder" on public.tp_pictures;
create policy "Eigene Bilder" on public.tp_pictures for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
revoke all on public.tp_pictures from anon;
grant select, insert, update, delete on public.tp_pictures to authenticated;

-- „Problem melden“ (feedback.js): Meldungen der Lehrkräfte an Stan. Bewusst lesbar (nicht verschlüsselt), die Lehrkraft sieht vor dem
-- Senden genau, was mitgeht. Schreiben geht nur über tp_send_report, lesen nur im Dashboard. Konto gelöscht = Meldungen gelöscht.
create table if not exists public.tp_reports (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('bug', 'material', 'idea')),
  message text not null check (length(message) between 1 and 4000),
  info jsonb not null default '{}'::jsonb check (octet_length(info::text) <= 8000),
  material text check (length(material) <= 12000),
  status text not null default 'neu' check (status in ('neu', 'in Arbeit', 'erledigt')),
  note text,                      -- Stans Notiz
  created_at timestamptz not null default now()
);
create index if not exists tp_reports_user_time on public.tp_reports (user_id, created_at);
alter table public.tp_reports enable row level security;   -- keine Policy: über die App kann niemand lesen oder ändern
revoke all on public.tp_reports from anon, authenticated;
revoke all on sequence public.tp_reports_id_seq from anon, authenticated;

create or replace function public.tp_send_report(p_kind text, p_text text, p_info jsonb default '{}'::jsonb, p_material text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet'; end if;
  -- nacheinander je Konto, sonst umgehen gleichzeitige Aufrufe das Tageslimit
  perform pg_advisory_xact_lock(hashtextextended('tp_send_report' || auth.uid()::text, 0));
  if (select count(*) from public.tp_reports where user_id = auth.uid() and created_at > now() - interval '1 day') >= 30 then
    raise exception 'Zu viele Meldungen an einem Tag';
  end if;
  insert into public.tp_reports (user_id, kind, message, info, material)
  values (auth.uid(), p_kind, trim(p_text), coalesce(p_info, '{}'::jsonb), nullif(p_material, ''));
end $$;
revoke all on function public.tp_send_report(text, text, jsonb, text) from public, anon;
grant execute on function public.tp_send_report(text, text, jsonb, text) to authenticated;

-- Übersicht für Stan: select * from tp_reports_overview; erledigt: update tp_reports set status = 'erledigt' where id = 1;
drop view if exists public.tp_reports_overview;
create view public.tp_reports_overview with (security_invoker = true) as
select r.id, r.created_at at time zone 'Europe/Berlin' as zeit, r.status, r.kind, a.email, a.plan, r.message, r.info, r.material,
       (select string_agg(distinct u.model, ', ') from public.tp_ai_usage u where u.user_id = r.user_id and u.job = r.info ->> 'Auftrag') as ki_modell,
       r.note
from public.tp_reports r left join public.tp_accounts a on a.user_id = r.user_id
order by r.created_at desc;
revoke all on public.tp_reports_overview from anon, authenticated;
