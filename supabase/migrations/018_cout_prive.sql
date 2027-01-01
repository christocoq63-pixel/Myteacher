-- MyTeacher : le coût d'un cours n'est plus lisible par l'élève (il reste visible dans l'administration).
-- À exécuter dans Supabase → SQL Editor du projet MyTeacher (Language_prof, vqhb…), après 017.
-- Peut être relancé sans risque. Ne modifie et n'efface aucune donnée : seulement un droit de lecture.

do $$ begin
  if to_regclass('public.lesson_sessions') is null or to_regclass('public.billing_customers') is null then
    raise exception 'MAUVAIS PROJET (ou 016 non exécuté) : ouvrez Language_prof (vqhb...)';
  end if;
end $$;

begin;
-- L'élève garde la lecture de ses séances, colonne par colonne, sans cost_usd.
revoke select on public.lesson_sessions from anon, authenticated;
grant select (id, user_id, room, started_at, ended_at, seconds, config) on public.lesson_sessions to authenticated;
commit;

notify pgrst, 'reload schema';

-- Contrôle : cout_visible = false, seances_visibles = true, admin_ok = true.
select has_column_privilege('authenticated', 'public.lesson_sessions', 'cost_usd', 'select') as cout_visible,
       has_column_privilege('authenticated', 'public.lesson_sessions', 'seconds', 'select') as seances_visibles,
       has_column_privilege('service_role', 'public.lesson_sessions', 'cost_usd', 'select') as admin_ok;
