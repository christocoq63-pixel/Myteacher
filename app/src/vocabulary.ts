// Séries de vocabulaire : lecture dans Supabase, révisions espacées, comparaison des réponses.
// Le contenu est préparé à l'avance (supabase/content) : rien n'est inventé par l'IA ici.
import { supabase } from './auth';
import { t } from './i18n';

export type VocabItem = {
  id: string;
  set_id: string;
  position: number;
  term: string;
  translation_fr: string;
  definition: string;
  sentence: string; // avec ___ à la place de la réponse
  answer: string;
  alternatives: string[];
  note: string | null;
};
export type VocabSet = { id: string; level: string; kind: 'word' | 'expression'; position: number; title: string; vocab_items: VocabItem[] };
export type Progress = { item_id: string; box: number; wrong: number; due_at: string; used_count: number };
export type VocabData = { sets: VocabSet[]; progress: Map<string, Progress>; best: Map<string, { score: number; total: number }> };

/** Niveaux de l'appli → niveaux européens des séries. */
const CEFR: Record<string, string[]> = { beginner: ['A1', 'A2'], intermediate: ['B1', 'B2'], advanced: ['C1', 'C2'] };
// Jours avant la prochaine révision, selon le nombre de bonnes réponses de suite.
const REVIEW_DAYS = [1, 2, 4, 9, 21, 45];
const DAY = 86_400_000;

export async function loadVocab(lang: string, level: string): Promise<VocabData> {
  if (!supabase) throw new Error('Supabase non configuré.');
  const [sets, progress, results] = await Promise.all([
    supabase.from('vocab_sets').select('id, level, kind, position, title, vocab_items(*)').eq('lang', lang).in('level', CEFR[level] ?? CEFR.intermediate).order('position'),
    supabase.from('vocab_progress').select('item_id, box, wrong, due_at, used_count'),
    supabase.from('vocab_results').select('set_id, score, total'),
  ]);
  if (sets.error || progress.error || results.error) throw new Error(t('Séries indisponibles pour le moment.'));
  const best: VocabData['best'] = new Map();
  for (const r of results.data as { set_id: string; score: number; total: number }[]) {
    if (r.score >= (best.get(r.set_id)?.score ?? -1)) best.set(r.set_id, r);
  }
  const list = (sets.data as VocabSet[]).map((s) => ({ ...s, vocab_items: [...s.vocab_items].sort((a, b) => a.position - b.position) }));
  return { sets: list, progress: new Map((progress.data as Progress[]).map((p) => [p.item_id, p])), best };
}

/** Niveau de mémorisation après une réponse : on monte d'un cran, ou on repart au début. */
export function nextProgress(old: Progress | undefined, itemId: string, correct: boolean, now = Date.now()): Progress {
  const due = old !== undefined && Date.parse(old.due_at) <= now;
  // Refaire un mot avant l'heure ne le fait pas monter plus vite.
  const box = !correct ? 0 : old === undefined ? 1 : due ? Math.min(5, old.box + 1) : old.box;
  const keep = correct && old !== undefined && !due;
  return {
    item_id: itemId,
    box,
    wrong: (old?.wrong ?? 0) + (correct ? 0 : 1),
    due_at: keep ? old.due_at : new Date(now + REVIEW_DAYS[box] * DAY).toISOString(),
    used_count: old?.used_count ?? 0,
  };
}

export async function saveProgress(p: Progress): Promise<void> {
  if (!supabase) return;
  // used_count n'est pas envoyé : seul le prof le met à jour.
  const { error } = await supabase
    .from('vocab_progress')
    .upsert({ item_id: p.item_id, box: p.box, wrong: p.wrong, due_at: p.due_at, practised_at: new Date().toISOString() }, { onConflict: 'user_id,item_id' });
  if (error) console.warn('Progrès non enregistré', error.message);
}

export async function saveResult(setId: string, score: number, total: number): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('vocab_results').insert({ set_id: setId, score, total });
  if (error) console.warn('Résultat non enregistré', error.message);
}

export function dueItems(data: VocabData, now = Date.now()): VocabItem[] {
  return data.sets
    .flatMap((s) => s.vocab_items)
    .filter((i) => {
      const p = data.progress.get(i.id);
      return p !== undefined && Date.parse(p.due_at) <= now;
    })
    .sort((a, b) => data.progress.get(a.id)!.due_at.localeCompare(data.progress.get(b.id)!.due_at));
}

const clean = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").replace(/[.!?,;:"]/g, '').replace(/\s+/g, ' ').trim();

export function isRight(item: VocabItem, given: string): boolean {
  const g = clean(given);
  return [item.answer, ...item.alternatives].some((a) => clean(a) === g);
}

/** Phrase à trou dictée en entier : ne garde que ce qui remplit « ___ ». Sinon, rend ce qui a été dit. */
export function gapFrom(sentence: string, heard: string): string {
  const words = (s: string) => s.split(/\s+/).filter((w) => clean(w));
  const [before, after = ''] = sentence.replace(/\([^)]*\)/g, '').split('___').map(words); // sans l'indice « (go) »
  const said = words(heard);
  const same = (a: string[], b: string[]) => a.length > 0 && clean(a.join(' ')) === clean(b.join(' '));
  const end = said.length - after.length;
  const whole = end > before.length && (same(before, said.slice(0, before.length)) || same([...after], said.slice(end)));
  return (whole ? said.slice(before.length, end).join(' ') : heard).replace(/[\s.,!?;:]+$/, '');
}

/** Indice : première lettre puis un point par lettre (« t•••••• »). */
export function hint(answer: string): string {
  return answer.slice(0, 1) + answer.slice(1).replace(/\p{L}/gu, '•');
}

export function shuffle<T>(list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
