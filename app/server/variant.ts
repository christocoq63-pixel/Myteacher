// Variante de la langue choisie par l'élève (anglais britannique, américain, australien…),
// tirée du catalogue partagé des accents : le texte produit par l'IA suit la même variante
// que la voix du prof.
import catalog from '../../shared/teachers.json' with { type: 'json' };

const ACCENTS = catalog.accents as Record<string, { id: string; prompt: string }[]>;

/** Consigne à ajouter au prompt, ou '' si l'accent est inconnu pour cette langue. */
export function varietyRule(lang: string, accent: unknown): string {
  const a = (ACCENTS[lang] ?? []).find((x) => x.id === accent);
  if (!a || (ACCENTS[lang] ?? []).length < 2) return '';
  return ` The learner is learning ${a.prompt}: every sentence you write in the target language must follow this variety (spelling, vocabulary, grammar and idioms).`;
}
