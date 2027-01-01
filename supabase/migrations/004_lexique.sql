-- MyTeacher : lexique personnel (mots enregistrés pendant la lecture).
-- À exécuter dans Supabase → SQL Editor du projet MyTeacher (Language_prof, vqhb…), après 003.

create table if not exists public.lexicon (
  id           bigint generated always as identity primary key,
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  lang         text not null check (char_length(lang) <= 10),
  word         text not null check (char_length(word) between 1 and 80),
  translation  text not null check (char_length(translation) <= 200),
  explanation  text check (char_length(explanation) <= 1000),
  example      text check (char_length(example) <= 500),
  context      text check (char_length(context) <= 600), -- phrase où le mot a été trouvé
  source_url   text check (char_length(source_url) <= 500),
  created_at   timestamptz not null default now(),
  unique (user_id, lang, word)
);
create index if not exists lexicon_user_lang on public.lexicon (user_id, lang, created_at desc);

alter table public.lexicon enable row level security;
drop policy if exists "lexicon: lecture des siens" on public.lexicon;
create policy "lexicon: lecture des siens" on public.lexicon
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "lexicon: ajout des siens" on public.lexicon;
create policy "lexicon: ajout des siens" on public.lexicon
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "lexicon: suppression des siens" on public.lexicon;
create policy "lexicon: suppression des siens" on public.lexicon
  for delete to authenticated using (user_id = auth.uid());

grant select, insert, delete on public.lexicon to authenticated;
grant select, insert, update, delete on public.lexicon to service_role;

notify pgrst, 'reload schema';
