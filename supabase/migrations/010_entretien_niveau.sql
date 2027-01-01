-- MyTeacher : résultat de l'entretien de niveau (3 minutes, à la première connexion).
-- Écrit par le prof (service_role). L'élève lit son résultat, sauf « about » (notes pour les profs).
-- À exécuter dans Supabase → SQL Editor du projet MyTeacher (Language_prof, vqhb…), après 009.

do $$ begin
  if to_regclass('public.student_details') is null then
    raise exception 'MAUVAIS PROJET (ou 009 non exécuté) : ouvrez Language_prof (vqhb...)';
  end if;
end $$;

create table if not exists public.level_assessments (
  id             bigint generated always as identity primary key,
  user_id        uuid not null references auth.users(id) on delete cascade,
  lang           text not null check (char_length(lang) <= 10),
  comprehension  text not null check (comprehension in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  speaking       text not null check (speaking in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  level          text not null check (level in ('beginner', 'intermediate', 'advanced')),
  summary        text not null default '' check (char_length(summary) <= 800),
  strengths      jsonb not null default '[]'::jsonb,
  to_work_on     jsonb not null default '[]'::jsonb,
  about          jsonb not null default '[]'::jsonb, -- ce que l'élève a dit de lui
  created_at     timestamptz not null default now()
);
create index if not exists level_assessments_user on public.level_assessments (user_id, lang, created_at desc);

alter table public.level_assessments enable row level security;
drop policy if exists "level_assessments: lecture des siens" on public.level_assessments;
create policy "level_assessments: lecture des siens" on public.level_assessments
  for select to authenticated using (user_id = auth.uid());

revoke all on public.level_assessments from anon, authenticated;
grant select (id, user_id, lang, comprehension, speaking, level, summary, strengths, to_work_on, created_at)
  on public.level_assessments to authenticated;
grant select, insert, update, delete on public.level_assessments to service_role;

notify pgrst, 'reload schema';
