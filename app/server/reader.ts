// Lecture de vrais textes (reprise du « lecteur » de MonProf, avec de vraies sources).
//
//   POST /api/reader/article  { lang, level, topic? | query? }   → un extrait d'article (voir sources.ts)
//   POST /api/reader/simplify { lang, level, native, title, text } → le même texte réécrit au niveau de l'élève
//   POST /api/reader/word     { lang, native, word, sentence }    → traduction + explication + exemple
//
// L'appli cite la source, le lien et la licence sous chaque texte, simplifié ou non.

import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import { type AccessEnv, fetchUsage, verifyUser } from './access.ts';
import { overLimit } from './limits.ts';
import { findArticle, TOPIC_IDS } from './sources.ts';
import { varietyRule } from './variant.ts';

const MODEL = 'claude-haiku-5-5';
const LANGS: Record<string, string> = {
  en: 'English', es: 'Spanish', de: 'German', it: 'Italian', pt: 'Portuguese', fr: 'French', ar: 'Arabic',
};
const NATIVE_NAMES: Record<string, string> = {
  fr: 'French', en: 'English', es: 'Spanish', pt: 'Portuguese', de: 'German',
};
const CEFR: Record<string, string> = { beginner: 'A2', intermediate: 'B1', advanced: 'C1' };

type Result = { status: number; body: unknown };

async function authorize(cfg: AccessEnv, authHeader: string | undefined): Promise<string | Result> {
  const userId = await verifyUser(cfg, authHeader);
  if (!userId) return { status: 401, body: { error: 'Connecte-toi pour lire des textes.' } };
  const usage = await fetchUsage(cfg, userId);
  if (!usage || usage.status !== 'active') return { status: 402, body: { error: 'Ton essai ou ton abonnement est terminé.' } };
  return userId;
}

export async function getArticle(cfg: AccessEnv, authHeader: string | undefined, body: Record<string, unknown>): Promise<Result> {
  const lang = typeof body.lang === 'string' && LANGS[body.lang] ? body.lang : null;
  if (!lang) return { status: 400, body: { error: 'Pas de textes pour cette langue.' } };
  const who = await authorize(cfg, authHeader);
  if (typeof who !== 'string') return who;

  const query = typeof body.query === 'string' ? body.query.trim().slice(0, 100) : '';
  const topic = TOPIC_IDS.includes(String(body.topic)) ? String(body.topic) : 'travel';
  const level = typeof body.level === 'string' && CEFR[body.level] ? body.level : 'intermediate';
  const exclude = new Set(Array.isArray(body.exclude) ? body.exclude.slice(0, 50).map(String) : []);
  const art = await findArticle({ lang, level, topic, query, exclude });
  if (art) return { status: 200, body: art };
  return { status: 404, body: query ? { error: 'Aucun texte trouvé sur ce sujet. Essaie un autre mot.' } : { error: 'Aucun texte disponible pour ce sujet.' } };
}

const Simplified = z.object({ text: z.string() });

export async function simplify(cfg: AccessEnv, apiKey: string, authHeader: string | undefined, body: Record<string, unknown>): Promise<Result> {
  const lang = typeof body.lang === 'string' && LANGS[body.lang] ? body.lang : null;
  const level = typeof body.level === 'string' && CEFR[body.level] ? body.level : 'intermediate';
  const native = typeof body.native === 'string' && NATIVE_NAMES[body.native] ? body.native : 'fr';
  const text = typeof body.text === 'string' ? body.text.slice(0, 6000) : '';
  if (!lang || !text) return { status: 400, body: { error: 'Requête invalide' } };
  const who = await authorize(cfg, authHeader);
  if (typeof who !== 'string') return who;
  const over = overLimit(who, { simplify: 1 });
  if (over) return { status: 429, body: { error: over } };

  const client = new Anthropic({ apiKey });
  const res = await client.messages.parse({
    model: MODEL,
    max_tokens: 6000,
    output_config: { effort: 'low', format: zodOutputFormat(Simplified) },
    system:
      `You adapt real texts for language learners. Rewrite the text in ${LANGS[lang]} at CEFR level ${CEFR[level]} ` +
      `for a learner whose native language is ${NATIVE_NAMES[native]}: keep the facts and the order of ideas, ` +
      'use shorter sentences and common words for that level, keep proper nouns, drop dates and details that are not essential. ' +
      'Keep about the same number of paragraphs, separated by a blank line. Write the result only in the target language.' +
      varietyRule(lang, body.accent),
    messages: [{ role: 'user', content: text }],
  });
  return { status: 200, body: { text: res.parsed_output?.text ?? '' } };
}

const WordInfo = z.object({
  lemma: z.string(), // forme de dictionnaire
  translation: z.string(),
  part_of_speech: z.string(),
  explanation: z.string(),
  example: z.string(),
});

export async function explainWord(cfg: AccessEnv, apiKey: string, authHeader: string | undefined, body: Record<string, unknown>): Promise<Result> {
  const lang = typeof body.lang === 'string' && LANGS[body.lang] ? body.lang : null;
  const native = typeof body.native === 'string' && NATIVE_NAMES[body.native] ? body.native : 'fr';
  const word = typeof body.word === 'string' ? body.word.slice(0, 60) : '';
  const sentence = typeof body.sentence === 'string' ? body.sentence.slice(0, 600) : '';
  if (!lang || !word.trim()) return { status: 400, body: { error: 'Requête invalide' } };
  const who = await authorize(cfg, authHeader);
  if (typeof who !== 'string') return who;
  const over = overLimit(who, { word: 1 });
  if (over) return { status: 429, body: { error: over } };

  const client = new Anthropic({ apiKey });
  const res = await client.messages.parse({
    model: MODEL,
    max_tokens: 1500,
    output_config: { effort: 'low', format: zodOutputFormat(WordInfo) },
    system:
      `You are a bilingual ${LANGS[lang]}–${NATIVE_NAMES[native]} dictionary for a learner. ` +
      `Give: lemma (dictionary form in ${LANGS[lang]}), translation in ${NATIVE_NAMES[native]} matching its meaning in the sentence, ` +
      `part_of_speech in ${NATIVE_NAMES[native]}, a one-sentence explanation in ${NATIVE_NAMES[native]} (meaning in this context, ` +
      `or the grammar of this form), and a short simple example sentence in ${LANGS[lang]}.` +
      varietyRule(lang, body.accent) +
      ' If the word belongs to another variety, say so in the explanation and give the equivalent of the learner\'s variety.',
    messages: [{ role: 'user', content: `Word: ${word}\nSentence: ${sentence}` }],
  });
  return { status: 200, body: res.parsed_output ?? { error: 'Pas d’explication pour ce mot.' } };
}
