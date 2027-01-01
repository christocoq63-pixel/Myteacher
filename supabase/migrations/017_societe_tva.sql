-- MyTeacher : société (facultative) et numéro de TVA intracommunautaire dans la fiche de l'élève.
-- À exécuter dans Supabase → SQL Editor du projet MyTeacher (Language_prof, vqhb…), après 016.
-- Peut être relancé sans risque. Ne modifie aucune fiche existante.

do $$ begin
  if to_regclass('public.student_details') is null or to_regclass('public.billing_customers') is null then
    raise exception 'MAUVAIS PROJET (ou 016 non exécuté) : ouvrez Language_prof (vqhb...)';
  end if;
end $$;

alter table public.student_details
  add column if not exists company text not null default ''
    constraint student_details_company check (char_length(company) <= 120),
  add column if not exists vat_number text not null default ''
    constraint student_details_vat check (vat_number = '' or (btrim(company) <> '' and vat_number ~ '^[A-Z]{2}[0-9A-Z+*]{2,12}$'));

notify pgrst, 'reload schema';

-- Contrôle : colonnes = 2.
select count(*) as colonnes from information_schema.columns
 where table_schema = 'public' and table_name = 'student_details' and column_name in ('company', 'vat_number');
