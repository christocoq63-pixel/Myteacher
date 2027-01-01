// Exercices ciblés sur les fautes de l'élève (reprise de MonProf).
//
//   POST /api/exercises        { lang, native } → 6 exercices, un par erreur récente de l'élève (les plus récentes d'abord)
//   POST /api/exercises/check  { lang, native, exercise, answer } → réponse juste ou non + explication
//
// Les erreurs viennent de la table user_errors (remplie par le prof pendant les cours).
// La clé Anthropic et la clé service_role restent sur le serveur.

import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import { type AccessEnv, fetchUsage, verifyUser } from './access.ts';
import { overLimit } from './limits.ts';
import { varietyRule } from './variant.ts';

// Haiku 5.5 : rapide et peu coûteux, suffisant pour des exercices courts.
const MODEL = 'claude-haiku-5-5';

const LANG_NAMES: Record<string, string> = {
  en: 'English', es: 'Spanish', de: 'German', it: 'Italian', pt: 'Portuguese', fr: 'French', ar: 'Arabic',
};
const NATIVE_NAMES: Record<string, string> = {
  fr: 'French', en: 'English', es: 'Spanish', pt: 'Portuguese', de: 'German',
};

const Exercise = z.object({
  type: z.enum(['fill_blank', 'transform', 'translate']),
  category: z.string(),
  instruction: z.string(), // consigne, dans la langue maternelle
  prompt: z.string(), // la phrase à compléter / transformer / traduire ; trou noté ___
  answer: z.string(), // réponse attendue
  explanation: z.string(), // règle, dans la langue maternelle
});
export type ExerciseT = z.infer<typeof Exercise>;
const ExerciseSet = z.object({ exercises: z.array(Exercise) });
const Verdict = z.object({ correct: z.boolean(), feedback: z.string() });

type ErrorRow = { original: string; correction: string; explanation: string | null; category: string; created_at: string };

export type ExercisesResult =
  | { status: 200; body: { exercises: ExerciseT[]; categories: string[]; errorsCount: number } }
  | { status: number; body: { error: string } };

async function authorize(cfg: AccessEnv, authHeader: string | undefined): Promise<string | { status: number; error: string }> {
  const userId = await verifyUser(cfg, authHeader);
  if (!userId) return { status: 401, error: 'Connecte-toi pour faire des exercices.' };
  const usage = await fetchUsage(cfg, userId);
  if (!usage || usage.status !== 'active') {
    return { status: 402, error: 'Ton essai ou ton abonnement est terminé.' };
  }
  return userId;
}

async function recentErrors(cfg: AccessEnv, userId: string, lang: string): Promise<ErrorRow[]> {
  const q = new URLSearchParams({
    select: 'original,correction,explanation,category,created_at',
    user_id: `eq.${userId}`,
    lang: `eq.${lang}`,
    order: 'created_at.desc',
    limit: '60',
  });
  const res = await fetch(`${cfg.supabaseUrl}/rest/v1/user_errors?${q}`, {
    headers: { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}` },
  });
  if (!res.ok) throw new Error(`user_errors HTTP ${res.status}`);
  return (await res.json()) as ErrorRow[];
}

const PER_SERIES = 6;

/** Séries déjà faites depuis la dernière erreur relevée : la suivante porte sur les erreurs d'après. */
async function seriesSince(cfg: AccessEnv, userId: string, lang: string, since: string): Promise<number> {
  const q = new URLSearchParams({ select: 'id', user_id: `eq.${userId}`, lang: `eq.${lang}`, created_at: `gt.${since}`, limit: '50' });
  const res = await fetch(`${cfg.supabaseUrl}/rest/v1/exercise_sessions?${q}`, {
    headers: { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}` },
  });
  return res.ok ? ((await res.json()) as unknown[]).length : 0;
}

/**
 * Le prof annonce un exercice sur chaque erreur qu'il explique : on prend donc les erreurs une par une,
 * de la plus récente à la plus ancienne, et chaque nouvelle série avance dans la liste.
 */
export function pickErrors<T extends { original: string; correction: string }>(errors: T[], series: number): T[] {
  const seen = new Set<string>();
  const distinct = errors.filter((e) => {
    const key = normalize(e.correction);
    return !seen.has(key) && Boolean(seen.add(key));
  });
  const pages = Math.max(1, Math.ceil(distinct.length / PER_SERIES));
  const start = (series % pages) * PER_SERIES;
  return distinct.slice(start, start + PER_SERIES);
}

function names(body: { lang?: unknown; native?: unknown }) {
  const lang = typeof body.lang === 'string' && LANG_NAMES[body.lang] ? body.lang : null;
  const native = typeof body.native === 'string' && NATIVE_NAMES[body.native] ? body.native : 'fr';
  return { lang, native };
}

export async function generateExercises(
  cfg: AccessEnv,
  apiKey: string,
  authHeader: string | undefined,
  body: { lang?: unknown; native?: unknown; accent?: unknown },
): Promise<ExercisesResult> {
  const { lang, native } = names(body);
  if (!lang) return { status: 400, body: { error: 'Langue non prise en charge pour les exercices.' } };
  const who = await authorize(cfg, authHeader);
  if (typeof who !== 'string') return { status: who.status, body: { error: who.error } };

  const errors = await recentErrors(cfg, who, lang);
  if (errors.length === 0) return { status: 200, body: { exercises: [], categories: [], errorsCount: 0 } };
  const over = overLimit(who, { exercises: 1 });
  if (over) return { status: 429, body: { error: over } };
  const chosen = pickErrors(errors, await seriesSince(cfg, who, lang, errors[0].created_at));
  const categories = [...new Set(chosen.map((e) => e.category))];
  const examples = chosen
    .map((e, i) => `${i + 1}. [${e.category}] "${e.original}" → "${e.correction}"${e.explanation ? ` (${e.explanation})` : ''}`)
    .join('\n');

  const client = new Anthropic({ apiKey });
  const res = await client.messages.parse({
    model: MODEL,
    max_tokens: 4000,
    output_config: { effort: 'low', format: zodOutputFormat(ExerciseSet) },
    system:
      `You write short practice exercises for a ${LANG_NAMES[lang]} learner whose native language is ${NATIVE_NAMES[native]}. ` +
      `Write instructions and explanations in ${NATIVE_NAMES[native]}; sentences to practise are in ${LANG_NAMES[lang]}, ` +
      'except for "translate" exercises whose prompt is in the native language and whose answer is in the target language.' +
      varietyRule(lang, body.accent),
    messages: [
      {
        role: 'user',
        content:
          `Here are mistakes this learner made recently in spoken lessons:\n${examples}\n\n` +
          `Write exactly ${PER_SERIES} NEW exercises that practise these same rules: at least one for EACH numbered mistake, in that order` +
          `${chosen.length < PER_SERIES ? ', then more on the same mistakes until you reach the total' : ''}. Use ` +
          'different everyday sentences (do not reuse the learner\'s sentences). Mix the types: ' +
          '"fill_blank" (prompt contains ___ for one missing word or short group), ' +
          '"transform" (e.g. put the sentence in the past / negative / plural), ' +
          '"translate" (short sentence). Each answer must be short and unambiguous. ' +
          'The "category" field is the category of the mistake it practises.',
      },
    ],
  });
  const exercises = (res.parsed_output?.exercises ?? []).slice(0, 8);
  return { status: 200, body: { exercises, categories, errorsCount: errors.length } };
}

function normalize(s: string) {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’']/g, "'")
    .replace(/[.!?¡¿,;:"«»]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function checkAnswer(
  cfg: AccessEnv,
  apiKey: string,
  authHeader: string | undefined,
  body: { lang?: unknown; native?: unknown; accent?: unknown; exercise?: unknown; answer?: unknown },
): Promise<{ status: number; body: unknown }> {
  const { lang, native } = names(body);
  const ex = Exercise.safeParse(body.exercise);
  const answer = typeof body.answer === 'string' ? body.answer.slice(0, 300) : '';
  if (!lang || !ex.success || !answer.trim()) return { status: 400, body: { error: 'Requête invalide' } };
  const who = await authorize(cfg, authHeader);
  if (typeof who !== 'string') return { status: who.status, body: { error: who.error } };

  // Réponse identique à l'attendu : pas besoin de l'IA.
  if (normalize(answer) === normalize(ex.data.answer)) {
    return { status: 200, body: { correct: true, feedback: '' } };
  }
  const over = overLimit(who, { answers: 1 });
  if (over) return { status: 429, body: { error: over } };
  const client = new Anthropic({ apiKey });
  const res = await client.messages.parse({
    model: MODEL,
    max_tokens: 1500,
    output_config: { effort: 'low', format: zodOutputFormat(Verdict) },
    system:
      `You grade one answer of a ${LANG_NAMES[lang]} learner. Accept any answer that is correct and natural, ` +
      'even if it differs from the expected one; ignore capitalisation, punctuation and accents typed without diacritics. ' +
      'The answer may have been dictated: ignore digits written for number words. For "fill_blank", the learner may also give the whole completed sentence. ' +
      `Feedback: one short sentence in ${NATIVE_NAMES[native]}, kind and concrete (empty if correct).` +
      varietyRule(lang, body.accent) +
      ' An answer written in another variety of the language is correct, but the feedback then gives the form of the learner\'s variety.',
    messages: [
      {
        role: 'user',
        content:
          `Exercise type: ${ex.data.type}\nInstruction: ${ex.data.instruction}\nPrompt: ${ex.data.prompt}\n` +
          `Expected answer: ${ex.data.answer}\nLearner answer: ${answer}`,
      },
    ],
  });
  const verdict = res.parsed_output ?? { correct: false, feedback: '' };
  return { status: 200, body: verdict };
}
