// Catalogue des profs et des accents : même fichier que l'agent (shared/teachers.json).
import catalog from '../../shared/teachers.json' with { type: 'json' };

export type Gender = 'female' | 'male';
export type Teacher = { id: string; name: string; gender: Gender; slot: number; simli_face: string };
export type Accent = { id: string; label: string; prompt: string };

export const TEACHERS = catalog.teachers as Teacher[];
const ACCENTS = catalog.accents as Record<string, Accent[]>;

export function accentsFor(lang: string): Accent[] {
  return ACCENTS[lang] ?? [];
}

export function teacherById(id: string): Teacher {
  return TEACHERS.find((t) => t.id === id) ?? TEACHERS[0];
}

/** Garde l'accent s'il existe pour la langue, sinon prend le premier. */
export function validAccent(lang: string, accent: string): string {
  const list = accentsFor(lang);
  return list.some((a) => a.id === accent) ? accent : (list[0]?.id ?? '');
}
