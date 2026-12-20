-- MyTeacher : mémoire du prof (par élève et par prof) et « skills » de l'administrateur.
-- À exécuter dans Supabase → SQL Editor (projet MyTeacher), après 001 à 004.

-- ─── Mémoire : ce que chaque prof a retenu de chaque élève ────────────────────
-- Écrite par le prof (clé service_role) à la fin de chaque cours.
-- L'élève peut la lire et l'effacer depuis l'appli.
create table if not exists public.teacher_memory (
  user_id         uuid not null references auth.users(id) on delete cascade,
  teacher         text not null check (char_length(teacher) <= 40),
  summary         text not null default '' check (char_length(summary) <= 4000),
  facts           jsonb not null default '[]'::jsonb,   -- liste de petites phrases (prénom, métier, goûts…)
  last_topics     text not null default '' check (char_length(last_topics) <= 1000),
  follow_up       text not null default '' check (char_length(follow_up) <= 1000), -- à reprendre au prochain cours
  lessons_count   int  not null default 0 check (lessons_count >= 0),
  last_lesson_at  timestamptz,
  updated_at      timestamptz not null default now(),
  primary key (user_id, teacher)
);

alter table public.teacher_memory enable row level security;
drop policy if exists "teacher_memory: lecture de la sienne" on public.teacher_memory;
create policy "teacher_memory: lecture de la sienne" on public.teacher_memory
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "teacher_memory: effacement de la sienne" on public.teacher_memory;
create policy "teacher_memory: effacement de la sienne" on public.teacher_memory
  for delete to authenticated using (user_id = auth.uid());

grant select, delete on public.teacher_memory to authenticated;
grant select, insert, update, delete on public.teacher_memory to service_role;

-- ─── Administrateurs ──────────────────────────────────────────────────────────
-- Aucun accès depuis le navigateur : seul le serveur (service_role) lit cette table.
create table if not exists public.app_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.app_admins enable row level security;
grant select, insert, delete on public.app_admins to service_role;

-- ─── Skills : consignes ajoutées par l'administrateur au prompt des profs ─────
-- Gérées uniquement par le serveur (page d'administration), lues par le prof.
create table if not exists public.teacher_skills (
  id           bigint generated always as identity primary key,
  title        text not null check (char_length(title) between 1 and 120),
  instructions text not null check (char_length(instructions) between 1 and 4000),
  teacher      text check (teacher is null or char_length(teacher) <= 40), -- null = tous les profs
  lang         text check (lang is null or char_length(lang) <= 10),       -- null = toutes les langues
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
alter table public.teacher_skills enable row level security;
grant select, insert, update, delete on public.teacher_skills to service_role;

notify pgrst, 'reload schema';

-- ─── À FAIRE UNE FOIS : devenir administrateur ────────────────────────────────
-- Remplacez l'adresse ci-dessous par celle de VOTRE compte MyTeacher, puis exécutez :
--
-- insert into public.app_admins (user_id)
--   select id from auth.users where email = 'votre-adresse@exemple.com'
--   on conflict do nothing;
