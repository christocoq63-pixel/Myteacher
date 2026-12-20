-- MyTeacher : réglages de l'école, choisis par l'administrateur (clé « llm » : cerveau des profs).
-- Lus et écrits seulement par le serveur.
-- À exécuter dans Supabase → SQL Editor du projet MyTeacher (Language_prof, vqhb…), après 010.

do $$ begin
  if to_regclass('public.level_assessments') is null then
    raise exception 'MAUVAIS PROJET (ou 010 non exécuté) : ouvrez Language_prof (vqhb...)';
  end if;
end $$;

create table if not exists public.app_settings (
  key         text primary key check (char_length(key) <= 40),
  value       text not null check (char_length(value) <= 200),
  updated_at  timestamptz not null default now()
);

alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;
grant select, insert, update, delete on public.app_settings to service_role;

notify pgrst, 'reload schema';
