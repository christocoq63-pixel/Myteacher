// Plafonds d'usage par élève et par 24 h pour ce qui coûte de l'argent hors des cours
// (les cours, eux, sont limités en minutes). Larges : un élève normal ne les atteint pas.
//
// Comptés en mémoire : un redémarrage du serveur les remet à zéro, ce qui suffit contre un abus
// tant qu'il n'y a qu'un seul serveur web.

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

/** Par 24 h. */
const DAILY = {
  exercises: 40, // séries générées
  answers: 400, // réponses vérifiées par l'IA
  simplify: 60, // textes simplifiés
  word: 400, // mots expliqués
  translate: 400, // traductions
  transcribe: 400, // dictées
  audio_bytes: 40_000_000, // son dicté
  speak_chars: 150_000, // caractères lus par une voix, soit une quinzaine d'articles
} as const;
/** Par minute, toutes fonctions confondues. */
const PER_MINUTE = 60;

export type Limited = keyof typeof DAILY;
type Counter = { since: number; used: Partial<Record<Limited, number>>; minute: number; calls: number };
const counters = new Map<string, Counter>();

export const LIMIT_DAY = 'Tu as beaucoup utilisé cette fonction aujourd’hui. Réessaie demain.';
export const LIMIT_MINUTE = 'Tu vas un peu trop vite. Réessaie dans une minute.';

/** Compte l'usage ; renvoie le message à montrer si le plafond est atteint (rien n'est alors compté). */
export function overLimit(userId: string, amounts: Partial<Record<Limited, number>>, now = Date.now()): string | null {
  if (counters.size > 5000) for (const [id, x] of counters) if (now - x.since >= DAY_MS) counters.delete(id);
  let c = counters.get(userId);
  if (!c || now - c.since >= DAY_MS) counters.set(userId, (c = { since: now, used: {}, minute: now, calls: 0 }));
  if (now - c.minute >= MINUTE_MS) Object.assign(c, { minute: now, calls: 0 });
  const wanted = Object.entries(amounts) as [Limited, number][];
  const full = wanted.find(([kind, n]) => (c.used[kind] ?? 0) + n > DAILY[kind]);
  if (full || c.calls >= PER_MINUTE) {
    console.warn('plafond atteint', userId.slice(0, 8), full?.[0] ?? 'par minute');
    return full ? LIMIT_DAY : LIMIT_MINUTE;
  }
  c.calls++;
  for (const [kind, n] of wanted) c.used[kind] = (c.used[kind] ?? 0) + n;
  return null;
}
