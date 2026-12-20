-- MyTeacher : textes lus et réponses ratées aux exercices, pour que le prof en parle en cours.
-- À exécuter dans Supabase → SQL Editor du projet MyTeacher (Language_prof, vqhb…), après 005.

-- Sécurité : s'arrête si on est dans un autre projet.
do $$ begin
  if to_regclass('public.teacher_memory') is null or to_regclass('public.lexicon') is null then
    raise exception 'MAUVAIS PROJET (ou 004/005 non exécutés) : ouvrez Language_prof (vqhb...)';
  end if;
end $$;

-- Textes lus jusqu'au bout dans « Lecture » (ajoutés par l'appli de l'élève).
create table if not exists public.reading_history (
  id       bigint generated always as identity primary key,
  user_id  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  lang     text not null check (char_length(lang) <= 10),
  title    text not null check (char_length(title) between 1 and 200),
  url      text check (char_length(url) <= 500),
  excerpt  text not null default '' check (char_length(excerpt) <= 600), -- début du texte
  read_at  timestamptz not null default now()
);
create index if not exists reading_history_user on public.reading_history (user_id, lang, read_at desc);

alter table public.reading_history enable row level security;
drop policy if exists "reading_history: ajout des siens" on public.reading_history;
create policy "reading_history: ajout des siens" on public.reading_history
  for insert to authenticated with check (user_id = auth.uid());

grant insert on public.reading_history to authenticated;
grant select, insert, update, delete on public.reading_history to service_role;

-- Temps de travail hors cours (les cours sont dans lesson_sessions), lu par l'administrateur.
create table if not exists public.study_time (
  id        bigint generated always as identity primary key,
  user_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  activity  text not null check (activity in ('exercises', 'reading', 'vocabulary')),
  lang      text not null check (char_length(lang) <= 10),
  seconds   int  not null check (seconds between 1 and 14400),
  ended_at  timestamptz not null default now()
);
create index if not exists study_time_user on public.study_time (user_id, ended_at desc);

alter table public.study_time enable row level security;
drop policy if exists "study_time: ajout des siens" on public.study_time;
create policy "study_time: ajout des siens" on public.study_time
  for insert to authenticated with check (user_id = auth.uid());

grant insert on public.study_time to authenticated;
grant select, insert, update, delete on public.study_time to service_role;

-- Réponses ratées de chaque série : [{ "prompt", "answer", "expected" }, …]
alter table public.exercise_sessions
  add column if not exists mistakes jsonb not null default '[]'::jsonb
  check (jsonb_typeof(mistakes) = 'array' and char_length(mistakes::text) <= 8000);

-- La mémoire du prof n'est visible que de l'administrateur : on retire l'accès de l'élève donné par 005.
drop policy if exists "teacher_memory: lecture de la sienne" on public.teacher_memory;
drop policy if exists "teacher_memory: effacement de la sienne" on public.teacher_memory;
revoke all on public.teacher_memory from authenticated, anon;

notify pgrst, 'reload schema';
