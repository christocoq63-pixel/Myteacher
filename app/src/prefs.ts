// Réglages de l'élève, enregistrés dans son compte (profiles.settings).
//
// En plus des réglages du cours (Choice), on garde :
//   teacherPicked   l'élève a déjà choisi son prof
//   courses         cours de l'élève, 2 au plus : une langue et son prof (la langue ne change plus)
//   look            look de l'appli, et theme:<look> sa couleur (voir theme.ts)
//   prof:<id>       profil réglé pour chaque prof : langue, accent, voix, apparence
//   level:<langue>  niveau de l'élève dans chaque langue
import { TEACHERS, validAccent } from './catalog';
import { type Choice, DEFAULT_CHOICE, OPTIONS } from './choices';

export type Prefs = { choice: Choice; extras: Record<string, string> };

export const PICKED = 'teacherPicked';
const STORAGE_KEY = 'prototype:choice';
/** Une langue et le prof qui l'enseigne. */
export type Course = { lang: string; teacher: string };
export const MAX_COURSES = 2;
const PROFILE_KEYS = ['lang', 'accent', 'tts', 'avatar'] as const;

const isExtra = (k: string) => k === PICKED || k === 'courses' || k === 'look' || k.startsWith('theme:') || k.startsWith('prof:') || k.startsWith('level:');

function normalize(raw: Record<string, unknown> | null | undefined): Choice {
  const c: Choice = { ...DEFAULT_CHOICE };
  for (const key of Object.keys(DEFAULT_CHOICE) as (keyof Choice)[]) {
    if (typeof raw?.[key] === 'string') c[key] = raw[key] as string;
  }
  for (const key of Object.keys(OPTIONS) as (keyof typeof OPTIONS)[]) {
    if (!OPTIONS[key].options.some((o) => o.value === c[key])) c[key] = DEFAULT_CHOICE[key];
  }
  if (!TEACHERS.some((t) => t.id === c.teacher)) c.teacher = DEFAULT_CHOICE.teacher;
  return { ...c, accent: validAccent(c.lang, c.accent) };
}

export function readPrefs(raw: Record<string, unknown> | null | undefined): Prefs {
  const extras = Object.fromEntries(Object.entries(raw ?? {}).filter(([k, v]) => isExtra(k) && typeof v === 'string')) as Record<string, string>;
  let choice = normalize(raw);
  const courses = storedCourses(extras);
  if (courses?.length && !courses.some((c) => c.lang === choice.lang && c.teacher === choice.teacher)) {
    const c = courses.find((x) => x.lang === choice.lang) ?? courses[0];
    choice = normalize({ ...choice, ...c });
  }
  return { choice, extras };
}

function storedCourses(extras: Record<string, string>): Course[] | null {
  if (extras.courses === undefined) return null;
  try {
    return (JSON.parse(extras.courses) as Course[])
      .filter((c) => OPTIONS.lang.options.some((o) => o.value === c.lang) && TEACHERS.some((t) => t.id === c.teacher))
      .slice(0, MAX_COURSES)
      .map(({ lang, teacher }) => ({ lang, teacher }));
  } catch {
    return null;
  }
}

/** Cours de l'élève. Compte d'avant cette règle : son prof et sa langue du moment deviennent son premier cours. */
export function readCourses(p: Prefs, started: boolean): Course[] {
  return storedCourses(p.extras) ?? (started || PICKED in p.extras ? [{ lang: p.choice.lang, teacher: p.choice.teacher }] : []);
}

export function withCourses(p: Prefs, courses: Course[]): Prefs {
  return { ...p, extras: { ...p.extras, courses: JSON.stringify(courses) } };
}

export function loadLocalPrefs(): Prefs {
  try {
    return readPrefs(JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'));
  } catch {
    return readPrefs(null);
  }
}

export function toSettings(p: Prefs): Record<string, string> {
  return { ...p.choice, ...p.extras };
}

export function storeLocalPrefs(p: Prefs): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(toSettings(p)));
}

/** Applique des changements : un prof retrouve son profil, une langue retrouve le niveau de l'élève. */
export function applyChanges(p: Prefs, changes: Partial<Choice>, knownLevel: (lang: string) => string | undefined): Prefs {
  const extras = { ...p.extras };
  let merged: Choice = { ...p.choice };
  const profile = (c: Choice) => JSON.stringify(Object.fromEntries(PROFILE_KEYS.map((k) => [k, c[k]])));
  if (changes.teacher) {
    if (PICKED in extras) extras[`prof:${p.choice.teacher}`] = profile(p.choice); // on retrouvera ce prof tel quel
    extras[PICKED] = '1';
    try {
      const saved = JSON.parse(extras[`prof:${changes.teacher}`] ?? '{}') as Record<string, unknown>;
      for (const k of PROFILE_KEYS) if (typeof saved[k] === 'string') merged[k] = saved[k];
    } catch {
      // profil illisible : on garde les réglages actuels
    }
  }
  merged = { ...merged, ...changes };
  if (merged.lang !== p.choice.lang && !changes.level) {
    extras[`level:${p.choice.lang}`] ??= p.choice.level;
    merged.level = extras[`level:${merged.lang}`] ?? knownLevel(merged.lang) ?? DEFAULT_CHOICE.level;
  }
  const choice = normalize(merged); // nouvelle langue → accent valide
  if (changes.level) extras[`level:${choice.lang}`] = choice.level;
  if (changes.teacher || PROFILE_KEYS.some((k) => k in changes)) {
    extras[`prof:${choice.teacher}`] = profile(choice);
  }
  return { choice, extras };
}
