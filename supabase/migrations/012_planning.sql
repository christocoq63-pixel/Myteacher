-- MyTeacher : planning de l'élève, rendez-vous avec son prof et rappels 15 minutes avant.
-- Le prof (agent) et le serveur passent par les fonctions ci-dessous : une seule règle de calcul.
-- Un élève a au plus UN rendez-vous prévu à la fois ; le suivant est créé d'après son planning.
-- À exécuter dans Supabase → SQL Editor du projet MyTeacher (Language_prof, vqhb…), après 011.

do $$ begin
  if to_regclass('public.app_settings') is null then
    raise exception 'MAUVAIS PROJET (ou 011 non exécuté) : ouvrez Language_prof (vqhb...)';
  end if;
end $$;

create table if not exists public.study_plans (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  days        smallint[] not null default '{1,2,3,4,5,6,7}' check (days <@ '{1,2,3,4,5,6,7}'::smallint[]), -- 1 = lundi ; vide = pas de rythme fixe
  at_time     time not null default '18:00',
  minutes     smallint not null default 15 check (minutes between 5 and 60),
  timezone    text not null default 'Europe/Paris',
  reminder    text not null default 'sms' check (reminder in ('sms', 'email', 'none')),
  teacher     text not null check (char_length(teacher) <= 40),
  lang        text not null check (char_length(lang) <= 5),
  native      text not null default 'fr' check (char_length(native) <= 5), -- langue du rappel
  updated_at  timestamptz not null default now()
);

create table if not exists public.appointments (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  starts_at    timestamptz not null,
  minutes      smallint not null check (minutes between 5 and 60),
  status       text not null default 'planned' check (status in ('planned', 'done', 'missed', 'cancelled')),
  reminded_at  timestamptz,
  reminder     text check (char_length(reminder) <= 60), -- résultat de l'envoi
  created_at   timestamptz not null default now()
);
create unique index if not exists appointments_one_planned on public.appointments (user_id) where status = 'planned';
create index if not exists appointments_user on public.appointments (user_id, starts_at desc);
create index if not exists appointments_due on public.appointments (starts_at) where status = 'planned';

alter table public.study_plans enable row level security;
alter table public.appointments enable row level security;
revoke all on public.study_plans, public.appointments from anon, authenticated;
grant select, insert, update, delete on public.study_plans, public.appointments to service_role;

-- Prochaine date du planning après p_after, à l'heure locale de l'élève (changement d'heure compris).
create or replace function public.plan_next_slot(p_days smallint[], p_time time, p_tz text, p_after timestamptz)
returns timestamptz language sql stable set search_path = public as $$
  select min(s) from (
    select (d + p_time) at time zone p_tz as s
    from (select (p_after at time zone p_tz)::date + g as d from generate_series(0, 8) g) x
    where extract(isodow from d)::smallint = any (p_days)
  ) y where s > p_after;
$$;

-- Crée le prochain rendez-vous d'après le planning, s'il n'y en a pas déjà un.
create or replace function public.plan_ensure_next(p_user uuid, p_after timestamptz)
returns void language sql set search_path = public as $$
  insert into public.appointments (user_id, starts_at, minutes)
  select p.user_id, n.s, p.minutes
  from public.study_plans p
  cross join lateral (select public.plan_next_slot(p.days, p.at_time, p.timezone, p_after) as s) n
  where p.user_id = p_user and n.s is not null
  on conflict (user_id) where status = 'planned' do nothing;
$$;

-- Rendez-vous passés depuis plus de 3 h : fait si un cours a eu lieu autour de l'heure prévue, sinon manqué.
create or replace function public.plan_settle(p_user uuid default null)
returns void language plpgsql set search_path = public as $$
declare a record;
begin
  for a in
    update public.appointments ap
    set status = case when exists (
      select 1 from public.lesson_sessions l
      where l.user_id = ap.user_id and l.started_at between ap.starts_at - interval '3 hours' and ap.starts_at + interval '3 hours'
    ) then 'done' else 'missed' end
    where ap.status = 'planned' and ap.starts_at < now() - interval '3 hours' and (p_user is null or ap.user_id = p_user)
    returning ap.user_id
  loop
    perform public.plan_ensure_next(a.user_id, now() + interval '30 minutes');
  end loop;
end $$;

-- Tout ce que le prof et l'appli doivent savoir.
create or replace function public.plan_view(p_user uuid, p_tz text default null)
returns jsonb language sql stable set search_path = public as $$
  with tz as (
    select coalesce((select timezone from public.study_plans where user_id = p_user),
                    (select name from pg_timezone_names where name = p_tz), 'Europe/Paris') as name
  ), last as (
    select status, starts_at from public.appointments
    where user_id = p_user and status in ('done', 'missed') order by starts_at desc limit 1
  )
  select jsonb_build_object(
    'now_local', to_char(now() at time zone tz.name, 'YYYY-MM-DD HH24:MI'),
    'timezone', tz.name,
    'plan', (select jsonb_build_object('days', days, 'time', to_char(at_time, 'HH24:MI'), 'minutes', minutes,
               'reminder', reminder, 'teacher', teacher, 'lang', lang) from public.study_plans where user_id = p_user),
    'next', (select jsonb_build_object('starts_at', starts_at, 'minutes', minutes,
               'local', to_char(starts_at at time zone tz.name, 'YYYY-MM-DD HH24:MI'))
             from public.appointments where user_id = p_user and status = 'planned'),
    'missed', (select to_char(starts_at at time zone tz.name, 'YYYY-MM-DD HH24:MI') from last where status = 'missed')
  ) from tz;
$$;

-- Enregistre le planning et recrée le prochain rendez-vous.
create or replace function public.plan_save(
  p_user uuid, p_days smallint[], p_time time, p_minutes int, p_reminder text, p_tz text, p_teacher text, p_lang text, p_native text
) returns jsonb language plpgsql set search_path = public as $$
declare v_tz text := coalesce((select name from pg_timezone_names where name = p_tz), 'Europe/Paris');
begin
  insert into public.study_plans (user_id, days, at_time, minutes, reminder, timezone, teacher, lang, native)
  values (p_user, p_days, p_time, p_minutes, p_reminder, v_tz, p_teacher, p_lang, p_native)
  on conflict (user_id) do update set days = excluded.days, at_time = excluded.at_time, minutes = excluded.minutes,
    reminder = excluded.reminder, timezone = excluded.timezone, teacher = excluded.teacher, lang = excluded.lang,
    native = excluded.native, updated_at = now();
  update public.appointments set status = 'cancelled' where user_id = p_user and status = 'planned';
  perform public.plan_ensure_next(p_user, now() + interval '30 minutes');
  return public.plan_view(p_user);
end $$;

-- Déplace le prochain rendez-vous (le planning habituel ne change pas). null si la date est impossible.
create or replace function public.plan_book(p_user uuid, p_local timestamp)
returns jsonb language plpgsql set search_path = public as $$
declare p public.study_plans; v_at timestamptz;
begin
  select * into p from public.study_plans where user_id = p_user;
  if not found then return null; end if;
  v_at := p_local at time zone p.timezone;
  if v_at < now() + interval '5 minutes' or v_at > now() + interval '60 days' then return null; end if;
  update public.appointments set status = 'cancelled' where user_id = p_user and status = 'planned';
  insert into public.appointments (user_id, starts_at, minutes) values (p_user, v_at, p.minutes);
  return public.plan_view(p_user);
end $$;

-- Début d'un cours : le rendez-vous proche (3 h avant ou après) est honoré et le suivant est pris.
create or replace function public.plan_checkin(p_user uuid, p_tz text default null, p_teacher text default null, p_lang text default null)
returns jsonb language plpgsql set search_path = public as $$
declare v_at timestamptz; v_view jsonb;
begin
  perform public.plan_settle(p_user);
  v_view := public.plan_view(p_user, p_tz); -- avant de marquer ce cours : garde l'absence précédente
  update public.study_plans set teacher = coalesce(p_teacher, teacher), lang = coalesce(p_lang, lang) where user_id = p_user;
  update public.appointments set status = 'done'
  where user_id = p_user and status = 'planned' and starts_at between now() - interval '3 hours' and now() + interval '3 hours'
  returning starts_at into v_at;
  if v_at is not null then
    perform public.plan_ensure_next(p_user, greatest(now(), v_at) + interval '30 minutes');
  end if;
  return public.plan_view(p_user, p_tz) || jsonb_build_object('missed', v_view -> 'missed', 'on_time', v_at is not null);
end $$;

-- Rappels à envoyer maintenant. Chaque rendez-vous n'est renvoyé qu'une fois (réservé avant l'envoi),
-- jamais plus de 3 rappels par élève en 24 h, et seulement si l'élève peut encore suivre un cours.
create or replace function public.plan_due_reminders()
returns table (appointment uuid, channel text, first_name text, phone text, country text, email text,
               teacher text, lang text, native text, minutes smallint, local_time text, missed_before boolean)
language plpgsql security definer set search_path = public as $$
begin
  perform public.plan_settle();
  return query
  with due as (
    update public.appointments a set reminded_at = now()
    from public.study_plans p
    where p.user_id = a.user_id and a.status = 'planned' and a.reminded_at is null and p.reminder <> 'none'
      and a.starts_at <= now() + interval '15 minutes' and a.starts_at > now() + interval '3 minutes'
      and a.created_at < a.starts_at - interval '20 minutes'
      and (select count(*) from public.appointments b where b.user_id = a.user_id and b.reminded_at > now() - interval '24 hours') < 3
      and exists (select 1 from public.usage_summary(a.user_id) u where u.status = 'active' and u.minutes_left >= 1)
    returning a.id, a.user_id, a.starts_at, a.minutes as m, p.reminder as r, p.teacher as t, p.lang as l, p.native as n, p.timezone as z
  )
  select d.id, d.r, s.first_name, s.phone, s.country, u.email::text, d.t, d.l, d.n, d.m,
         to_char(d.starts_at at time zone d.z, 'HH24:MI'),
         coalesce((select b.status = 'missed' from public.appointments b
                   where b.user_id = d.user_id and b.status in ('done', 'missed') order by b.starts_at desc limit 1), false)
  from due d join auth.users u on u.id = d.user_id left join public.student_details s on s.user_id = d.user_id;
end $$;

-- Fonctions réservées au serveur.
do $$ declare f text; begin
  foreach f in array array[
    'plan_next_slot(smallint[], time, text, timestamptz)', 'plan_ensure_next(uuid, timestamptz)', 'plan_settle(uuid)',
    'plan_view(uuid, text)', 'plan_save(uuid, smallint[], time, int, text, text, text, text, text)',
    'plan_book(uuid, timestamp)', 'plan_checkin(uuid, text, text, text)', 'plan_due_reminders()'
  ] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
