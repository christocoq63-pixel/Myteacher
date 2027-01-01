-- MyTeacher : historique daté des conversations dans le carnet du prof.
-- À exécuter dans Supabase → SQL Editor du projet MyTeacher (Language_prof, vqhb…), après 012.
--
-- journal : un élément par cours (20 au plus, le plus récent d'abord) :
--   { "at": début du cours, "topics": sujets, "notes": [{ "time": "18:05", "text": ce que l'élève a dit }],
--     "turns": [{ "at": date et heure, "who": "teacher" ou "learner", "text": … }] }  ← derniers échanges, dernier cours seulement
-- Comme le reste du carnet : lisible par l'administrateur seulement, effacé avec lui.

do $$ begin
  if to_regclass('public.teacher_memory') is null or to_regclass('public.study_plans') is null then
    raise exception 'MAUVAIS PROJET (ou 012 non exécuté) : ouvrez Language_prof (vqhb...)';
  end if;
end $$;

alter table public.teacher_memory
  add column if not exists journal jsonb not null default '[]'::jsonb;
alter table public.teacher_memory drop constraint if exists teacher_memory_journal_list;
alter table public.teacher_memory add constraint teacher_memory_journal_list check (jsonb_typeof(journal) = 'array');

notify pgrst, 'reload schema';

-- Contrôle : 1 attendu.
select count(*) as colonne_journal from information_schema.columns
 where table_schema = 'public' and table_name = 'teacher_memory' and column_name = 'journal';
