-- MyTeacher : erreurs relevées pendant les cours et séances d'exercices.
-- À exécuter dans Supabase → SQL Editor, après 001 et 002.

-- Erreurs repérées par le prof pendant le cours vocal (écrites par le serveur).
create table if not exists public.user_errors (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  lang        text not null,
  room        text,
  created_at  timestamptz not null default now(),
  original    text not null check (char_length(original) <= 500),
  correction  text not null check (char_length(correction) <= 500),
  explanation text check (char_length(explanation) <= 1000),
  category    text not null check (category in
                ('grammar','conjugation','tense','agreement','word_order','preposition','article','vocabulary','pronunciation','other'))
);
create index if not exists user_errors_user_lang on public.user_errors (user_id, lang, created_at desc);

alter table public.user_errors enable row level security;
drop policy if exists "user_errors: lecture des siennes" on public.user_errors;
create policy "user_errors: lecture des siennes" on public.user_errors
  for select to authenticated using (user_id = auth.uid());

-- Séances d'exercices (l'élève enregistre son propre score).
create table if not exists public.exercise_sessions (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  lang        text not null check (char_length(lang) <= 10),
  created_at  timestamptz not null default now(),
  score       int not null check (score >= 0),
  total       int not null check (total > 0 and total <= 50 and score <= total),
  categories  text[] not null default '{}'
);
create index if not exists exercise_sessions_user on public.exercise_sessions (user_id, created_at desc);

alter table public.exercise_sessions enable row level security;
drop policy if exists "exercise_sessions: lecture des siennes" on public.exercise_sessions;
create policy "exercise_sessions: lecture des siennes" on public.exercise_sessions
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "exercise_sessions: ajout des siennes" on public.exercise_sessions;
create policy "exercise_sessions: ajout des siennes" on public.exercise_sessions
  for insert to authenticated with check (user_id = auth.uid());

-- Droits explicites (voir 002).
grant select on public.user_errors to authenticated;
grant select, insert on public.exercise_sessions to authenticated;
grant select, insert, update, delete on public.user_errors, public.exercise_sessions to service_role;
