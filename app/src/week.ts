// Ce que l'élève a fait cette semaine et aujourd'hui, pour l'accueil « Parcours du jour ».
import { supabase } from './auth';

export type Week = { lessonDays: string[]; exercisesToday: boolean; vocabularyToday: boolean };

/** Jour local « 2026-12-19 ». */
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Les sept jours de la semaine en cours, du lundi au dimanche. */
export function weekDays(today = new Date()): Date[] {
  const back = (today.getDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, i) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - back + i));
}

export async function loadWeek(): Promise<Week | null> {
  if (!supabase) return null;
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  // Chaque élève ne lit que ses propres lignes (règles d'accès des tables).
  const [lessons, exercises, vocabulary] = await Promise.all([
    supabase.from('lesson_sessions').select('started_at').gte('started_at', weekDays(now)[0].toISOString()),
    supabase.from('exercise_sessions').select('id').gte('created_at', midnight).limit(1),
    supabase.from('vocab_results').select('id').gte('created_at', midnight).limit(1),
  ]);
  if (lessons.error) return null;
  return {
    lessonDays: [...new Set((lessons.data as { started_at: string }[]).map((l) => dayKey(new Date(l.started_at))))],
    exercisesToday: Boolean(exercises.data?.length),
    vocabularyToday: Boolean(vocabulary.data?.length),
  };
}
