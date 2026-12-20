-- MyTeacher : droits d'accès explicites aux tables.
-- Les projets Supabase récents n'accordent plus automatiquement les droits
-- sur les nouvelles tables du schéma public : sans ce script, même la clé
-- serveur reçoit « permission denied » (HTTP 403).
-- La Row Level Security de 001 continue de filtrer ligne par ligne.

grant usage on schema public to authenticated, service_role;

-- Élève connecté : lit son profil et le modifie ; lit ses droits et ses séances.
grant select, update (display_name, settings) on public.profiles to authenticated;
grant select on public.entitlements to authenticated;
grant select on public.lesson_sessions to authenticated;
grant execute on function public.usage_summary(uuid) to authenticated;

-- Serveur (clé service_role, jamais dans l'appli) : tout.
grant select, insert, update, delete on public.profiles, public.entitlements, public.lesson_sessions to service_role;
grant execute on function public.usage_summary(uuid) to service_role;
