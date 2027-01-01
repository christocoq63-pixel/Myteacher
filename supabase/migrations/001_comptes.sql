-- MyTeacher : comptes élèves, droits d'accès et séances de cours.
-- À exécuter une fois dans Supabase : Dashboard → SQL Editor → coller → Run.
--
-- Principes de sécurité :
-- - Row Level Security partout : un élève ne voit que ses propres lignes.
-- - L'élève peut modifier son profil (réglages), mais JAMAIS ses droits
--   (essai, abonnement, quota) ni ses séances : seul le serveur (clé
--   service_role, jamais envoyée au navigateur) écrit dans ces tables.

-- ─── Profil : réglages du cours mémorisés ────────────────────────────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 60),
  settings jsonb not null default '{}'::jsonb
    check (pg_column_size(settings) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profil : lecture par son propriétaire"
  on public.profiles for select using (auth.uid() = id);
create policy "profil : modification par son propriétaire"
  on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

-- ─── Droits : essai, abonnement, quota de minutes ────────────────────────────
-- plan   : 'trial' (essai) ou 'monthly' (abonnement)
-- status : 'active' ou 'inactive'
-- period_start / period_end : période en cours (essai ou mois payé)
-- minutes_quota : minutes de cours autorisées sur la période
create table if not exists public.entitlements (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan text not null default 'trial' check (plan in ('trial', 'monthly')),
  status text not null default 'active' check (status in ('active', 'inactive')),
  period_start timestamptz not null default now(),
  period_end timestamptz not null default (now() + interval '7 days'),
  minutes_quota integer not null default 60 check (minutes_quota >= 0),
  updated_at timestamptz not null default now()
);

alter table public.entitlements enable row level security;

create policy "droits : lecture par son propriétaire"
  on public.entitlements for select using (auth.uid() = user_id);
-- Pas de policy insert/update/delete : seul le service_role écrit.

-- ─── Séances : une ligne par cours, écrite par le prof (agent) ───────────────
create table if not exists public.lesson_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  room text not null,
  started_at timestamptz not null,
  ended_at timestamptz not null default now(),
  seconds integer not null check (seconds >= 0),
  cost_usd numeric(10, 4),
  config jsonb not null default '{}'::jsonb
);

create index if not exists lesson_sessions_user_started
  on public.lesson_sessions (user_id, started_at desc);

alter table public.lesson_sessions enable row level security;

create policy "séances : lecture par son propriétaire"
  on public.lesson_sessions for select using (auth.uid() = user_id);

-- ─── Minutes utilisées sur la période en cours ───────────────────────────────
-- security invoker : respecte la RLS (un élève ne compte que ses séances) ;
-- appelée avec la clé service_role par le serveur pour n'importe quel élève.
create or replace function public.usage_summary(p_user uuid)
returns table (
  plan text,
  status text,
  period_end timestamptz,
  minutes_quota integer,
  minutes_used numeric,
  minutes_left numeric
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    e.plan,
    case when e.status = 'active' and now() < e.period_end then 'active' else 'inactive' end,
    e.period_end,
    e.minutes_quota,
    round(coalesce(sum(s.seconds), 0) / 60.0, 1),
    greatest(0, round(e.minutes_quota - coalesce(sum(s.seconds), 0) / 60.0, 1))
  from public.entitlements e
  left join public.lesson_sessions s
    on s.user_id = e.user_id and s.started_at >= e.period_start
  where e.user_id = p_user
  group by e.user_id, e.plan, e.status, e.period_end, e.minutes_quota;
$$;

-- ─── À l'inscription : profil + essai gratuit ────────────────────────────────
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  insert into public.entitlements (user_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Horodatage automatique des modifications de profil.
create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- ─── Activation manuelle d'un abonnement (en attendant RevenueCat) ───────────
-- Exemple, à lancer dans le SQL Editor :
--   select public.activate_subscription('eleve@example.com');
create or replace function public.activate_subscription(p_email text, p_minutes integer default 900)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid;
begin
  select id into v_user from auth.users where lower(email) = lower(p_email);
  if v_user is null then
    raise exception 'Aucun compte pour %', p_email;
  end if;
  update public.entitlements
     set plan = 'monthly', status = 'active',
         period_start = now(), period_end = now() + interval '1 month',
         minutes_quota = p_minutes, updated_at = now()
   where user_id = v_user;
end;
$$;

-- Ces fonctions d'administration ne sont pas appelables depuis l'appli.
revoke execute on function public.activate_subscription(text, integer) from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
