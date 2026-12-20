-- MyTeacher : séries de vocabulaire et d'expressions préparées à l'avance, et progrès de l'élève.
-- À exécuter dans Supabase → SQL Editor du projet MyTeacher (Language_prof, vqhb…), après 006.
-- Le contenu des séries est dans 008.

do $$ begin
  if to_regclass('public.reading_history') is null then
    raise exception 'MAUVAIS PROJET (ou 006 non exécuté) : ouvrez Language_prof (vqhb...)';
  end if;
end $$;

-- ─── Contenu (le même pour tous, lecture seule pour les élèves) ───────────────
create table if not exists public.vocab_sets (
  id        text primary key check (char_length(id) <= 40),
  lang      text not null check (char_length(lang) <= 10),
  level     text not null check (level in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  kind      text not null check (kind in ('word', 'expression')),
  position  int  not null default 0,
  title     text not null check (char_length(title) <= 120),
  active    boolean not null default true
);
create table if not exists public.vocab_items (
  id              text primary key check (char_length(id) <= 50),
  set_id          text not null references public.vocab_sets(id) on delete cascade,
  position        int  not null,
  term            text not null,
  translation_fr  text not null,
  definition      text not null,                -- dans la langue apprise
  sentence        text not null check (position('___' in sentence) > 0),
  answer          text not null,                -- ce qui remplace ___
  alternatives    text[] not null default '{}', -- autres orthographes acceptées
  note            text
);
create index if not exists vocab_items_set on public.vocab_items (set_id, position);

alter table public.vocab_sets enable row level security;
alter table public.vocab_items enable row level security;
drop policy if exists "vocab_sets: lecture" on public.vocab_sets;
create policy "vocab_sets: lecture" on public.vocab_sets for select to authenticated using (active);
drop policy if exists "vocab_items: lecture" on public.vocab_items;
create policy "vocab_items: lecture" on public.vocab_items for select to authenticated using (true);
grant select on public.vocab_sets, public.vocab_items to authenticated;
grant select, insert, update, delete on public.vocab_sets, public.vocab_items to service_role;

-- ─── Progrès : un mot monte d'un niveau à chaque bonne réponse (révisions espacées) ───
create table if not exists public.vocab_progress (
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_id       text not null references public.vocab_items(id) on delete cascade,
  box           int  not null default 0 check (box between 0 and 5),
  wrong         int  not null default 0 check (wrong >= 0),
  due_at        timestamptz not null default now(),  -- prochaine révision
  practised_at  timestamptz not null default now(),
  used_count    int  not null default 0 check (used_count >= 0), -- cours où l'élève l'a employé (écrit par le prof)
  last_used_at  timestamptz,
  primary key (user_id, item_id)
);
create index if not exists vocab_progress_due on public.vocab_progress (user_id, due_at);

-- Une ligne par série terminée.
create table if not exists public.vocab_results (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  set_id      text not null references public.vocab_sets(id) on delete cascade,
  score       int not null check (score >= 0),
  total       int not null check (total between 1 and 100 and score <= total),
  created_at  timestamptz not null default now()
);
create index if not exists vocab_results_user on public.vocab_results (user_id, created_at desc);

alter table public.vocab_progress enable row level security;
alter table public.vocab_results enable row level security;
drop policy if exists "vocab_progress: les siens" on public.vocab_progress;
create policy "vocab_progress: les siens" on public.vocab_progress
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "vocab_results: les siens" on public.vocab_results;
create policy "vocab_results: les siens" on public.vocab_results
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update on public.vocab_progress to authenticated;
grant select, insert on public.vocab_results to authenticated;
grant select, insert, update, delete on public.vocab_progress, public.vocab_results to service_role;

notify pgrst, 'reload schema';
