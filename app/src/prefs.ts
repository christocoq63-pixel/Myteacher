// Réglages de l'élève, enregistrés dans son compte (profiles.settings).
//
// En plus des réglages du cours (Choice), on garde :
//   teacherPicked   l'élève a déjà choisi son prof
//   prof:<id>       profil réglé pour chaque prof : langue, accent, voix, apparence
//   level:<langue>  niveau de l'élève dans chaque langue
import { TEACHERS, validAccent } from './catalog';
import { type Choice, DEFAULT_CHOICE, OPTIONS } from './choices';

export type Prefs = { choice: Choice; extras: Record<string, string> };

export const PICKED = 'teacherPicked';
const STORAGE_KEY = 'prototype:choice';
const PROFILE_KEYS = ['lang', 'accent', 'tts', 'avatar'] as const;

const isExtra = (k: string) => k === PICKED || k.startsWith('prof:') || k.startsWith('level:');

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
  return { choice: normalize(raw), extras };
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
  if (changes.teacher) {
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
    extras[`prof:${choice.teacher}`] = JSON.stringify(Object.fromEntries(PROFILE_KEYS.map((k) => [k, choice[k]])));
  }
  return { choice, extras };
}
