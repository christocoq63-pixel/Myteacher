-- MyTeacher : essai gratuit de 15 jours et 225 minutes ; abonnement payé par Stripe (au mois ou à l'année).
-- À exécuter dans Supabase → SQL Editor du projet MyTeacher (Language_prof, vqhb…), après 015.
-- Peut être relancé sans risque.

do $$ begin
  if to_regclass('public.entitlements') is null or to_regclass('public.study_plans') is null then
    raise exception 'MAUVAIS PROJET (ou 012 non exécuté) : ouvrez Language_prof (vqhb...)';
  end if;
end $$;

begin;

-- ─── Essai : 15 jours, 225 minutes (server/admin.ts utilise les mêmes valeurs) ───
alter table public.entitlements alter column period_end set default (now() + interval '15 days');
alter table public.entitlements alter column minutes_quota set default 225;

-- Essais déjà ouverts : même durée, comptée depuis leur début. Les prolongations plus longues sont gardées.
update public.entitlements
   set period_end = greatest(period_end, period_start + interval '15 days'),
       minutes_quota = greatest(minutes_quota, 225),
       updated_at = now()
 where plan = 'trial' and (period_end < period_start + interval '15 days' or minutes_quota < 225);

-- ─── Abonnement Stripe ───
-- billing : null = essai ou abonnement accordé à la main ; 'month' / 'year' = payé par Stripe.
alter table public.entitlements add column if not exists billing text;
alter table public.entitlements drop constraint if exists entitlements_billing_check;
alter table public.entitlements add constraint entitlements_billing_check check (billing in ('month', 'year'));

-- Client Stripe de chaque élève. Aucun numéro de carte ici : ils restent chez Stripe.
create table if not exists public.billing_customers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  stripe_customer_id text not null unique,
  created_at timestamptz not null default now()
);
alter table public.billing_customers enable row level security; -- aucune policy : serveur seulement
revoke all on public.billing_customers from anon, authenticated;
grant select, insert, update, delete on public.billing_customers to service_role;

-- ─── Minutes : à l'année aussi, elles repartent à zéro chaque mois ───
-- minutes_until : jour où les minutes se renouvellent (= period_end, sauf abonnement annuel).
drop function if exists public.usage_summary(uuid);
create function public.usage_summary(p_user uuid)
returns table (
  plan text,
  status text,
  period_end timestamptz,
  minutes_quota integer,
  minutes_used numeric,
  minutes_left numeric,
  billing text,
  minutes_until timestamptz
)
language sql
stable
security invoker
set search_path = public
as $$
  with e as (
    select x.*,
      case when x.billing = 'year' and now() >= x.period_start
        then (extract(year from age(now(), x.period_start)) * 12 + extract(month from age(now(), x.period_start)))::int
        else 0 end as months
    from public.entitlements x
    where x.user_id = p_user
  ), w as (
    select e.*,
      e.period_start + make_interval(months => e.months) as count_from,
      case when e.billing = 'year'
        then least(e.period_end, e.period_start + make_interval(months => e.months + 1))
        else e.period_end end as count_to
    from e
  ), used as (
    select coalesce(sum(s.seconds), 0) / 60.0 as minutes
    from w join public.lesson_sessions s on s.user_id = w.user_id and s.started_at >= w.count_from
  )
  select
    w.plan,
    case when w.status = 'active' and now() < w.period_end then 'active' else 'inactive' end,
    w.period_end,
    w.minutes_quota,
    round(used.minutes, 1),
    greatest(0, round(w.minutes_quota - used.minutes, 1)),
    w.billing,
    w.count_to
  from w cross join used;
$$;
revoke execute on function public.usage_summary(uuid) from public, anon;
grant execute on function public.usage_summary(uuid) to authenticated, service_role;

-- Abonnement accordé à la main : ne dépend pas de Stripe.
create or replace function public.activate_subscription(p_email text, p_minutes integer default 900)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
begin
  select id into v_user from auth.users where lower(email) = lower(p_email);
  if v_user is null then
    raise exception 'Aucun compte pour %', p_email;
  end if;
  update public.entitlements
     set plan = 'monthly', status = 'active', billing = null,
         period_start = now(), period_end = now() + interval '1 month',
         minutes_quota = p_minutes, updated_at = now()
   where user_id = v_user;
end;
$$;
revoke execute on function public.activate_subscription(text, integer) from public, anon, authenticated;

commit;

notify pgrst, 'reload schema';

-- Contrôle : essais_15_jours = essais, table_stripe = true.
select count(*) filter (where plan = 'trial') as essais,
       count(*) filter (where plan = 'trial' and period_end >= period_start + interval '15 days' and minutes_quota >= 225) as essais_15_jours,
       to_regclass('public.billing_customers') is not null as table_stripe
  from public.entitlements;
