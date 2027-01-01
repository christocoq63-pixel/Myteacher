-- MyTeacher : option « 2e prof » (une deuxième langue), accordée élève par élève par l'administrateur.
-- À exécuter dans Supabase → SQL Editor du projet MyTeacher (Language_prof, vqhb…), après 014.
--
-- Non par défaut. Comme les autres droits : lisible par l'élève, modifiable par le serveur seulement.
-- Plus tard, cette option sera aussi activée par le paiement.

do $$ begin
  if to_regclass('public.entitlements') is null or to_regclass('public.study_plans') is null then
    raise exception 'MAUVAIS PROJET (ou 012 non exécuté) : ouvrez Language_prof (vqhb...)';
  end if;
end $$;

alter table public.entitlements
  add column if not exists second_teacher boolean not null default false;

notify pgrst, 'reload schema';

-- Contrôle : 1 attendu.
select count(*) as colonne_2e_prof from information_schema.columns
 where table_schema = 'public' and table_name = 'entitlements' and column_name = 'second_teacher';
