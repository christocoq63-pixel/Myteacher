// Résultats de l'entretien de niveau (table level_assessments, écrite par le prof).
import { supabase } from './auth';

export type Assessment = {
  lang: string;
  comprehension: string; // A1 à C2
  speaking: string;
  level: 'beginner' | 'intermediate' | 'advanced';
  summary: string;
  strengths: string[];
  to_work_on: string[];
  created_at: string;
};

export const LEVEL_LABELS: Record<Assessment['level'], string> = { beginner: 'Débutant', intermediate: 'Intermédiaire', advanced: 'Avancé' };

/** Durée de l'entretien, en minutes (même durée dans agent/interview.py). */
export const INTERVIEW_MINUTES = 7;

/** Le créole est transcrit comme du français : son niveau ne peut pas être jugé. */
export const canInterview = (lang: string) => lang !== 'mfe';

/** Du plus récent au plus ancien ; null si on ne peut pas le savoir (table absente, réseau). */
export async function loadAssessments(): Promise<Assessment[] | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('level_assessments')
    .select('lang, comprehension, speaking, level, summary, strengths, to_work_on, created_at')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) console.warn('Niveaux illisibles', error.message);
  return error ? null : (data as Assessment[]);
}
