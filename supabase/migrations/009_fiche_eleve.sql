-- MyTeacher : fiche de l'élève (nom, prénom, adresse, téléphone), demandée à la création du compte.
-- L'e-mail reste dans auth.users. Données personnelles : lisibles par l'élève lui-même et par le
-- serveur (administration), jamais transmises au prof ni à l'IA.
-- À exécuter dans Supabase → SQL Editor du projet MyTeacher (Language_prof, vqhb…), après 008.

do $$ begin
  if to_regclass('public.vocab_sets') is null then
    raise exception 'MAUVAIS PROJET (ou 007 non exécuté) : ouvrez Language_prof (vqhb...)';
  end if;
end $$;

create table if not exists public.student_details (
  user_id      uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  last_name    text not null check (char_length(btrim(last_name)) between 1 and 80),
  first_name   text not null check (char_length(btrim(first_name)) between 1 and 80),
  address      text not null check (char_length(btrim(address)) between 1 and 200),
  postal_code  text not null default '' check (char_length(postal_code) <= 12), -- vide : pays sans code postal
  city         text not null check (char_length(btrim(city)) between 1 and 100),
  country      text not null check (country ~ '^[A-Z]{2}$'),                    -- code ISO : FR, MU…
  phone        text not null check (phone ~ '^\+?[0-9][0-9 .()/-]{5,24}$'),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

alter table public.student_details enable row level security;
drop policy if exists "student_details: la sienne" on public.student_details;
create policy "student_details: la sienne" on public.student_details
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.student_details from anon, authenticated;
grant select, insert, update on public.student_details to authenticated;
grant select, insert, update, delete on public.student_details to service_role;

notify pgrst, 'reload schema';
