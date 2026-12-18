// Lecture de vrais textes (reprise du « lecteur » de MonProf, avec de vraies sources).
//
//   POST /api/reader/article  { lang, topic? | query? }          → un extrait d'article Wikipédia
//   POST /api/reader/simplify { lang, level, native, title, text } → le même texte réécrit au niveau de l'élève
//   POST /api/reader/word     { lang, native, word, sentence }    → traduction + explication + exemple
//
// Wikipédia est sous licence CC BY-SA 4.0 : le texte peut être affiché et adapté
// à condition de citer la source (titre + lien) et la licence — fait par l'appli.

import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import { type AccessEnv, fetchUsage, verifyUser } from './access.ts';
import { varietyRule } from './variant.ts';

const MODEL = 'claude-haiku-5-5';
// Wikimedia demande un User-Agent qui identifie l'outil (sans donnée personnelle).
const UA = 'MyTeacher/0.1 (language learning prototype)';

const WIKI_LANGS: Record<string, string> = {
  en: 'English', es: 'Spanish', de: 'German', it: 'Italian', pt: 'Portuguese', fr: 'French', ar: 'Arabic',
};
const NATIVE_NAMES: Record<string, string> = {
  fr: 'French', en: 'English', es: 'Spanish', pt: 'Portuguese', de: 'German',
};
const CEFR: Record<string, string> = { beginner: 'A2', intermediate: 'B1', advanced: 'C1' };

/** Sujets → articles de départ (titres de la Wikipédia anglaise, reliés à chaque langue). */
export const TOPICS: Record<string, string[]> = {
  travel: ['Paris', 'Kyoto', 'Machu Picchu', 'Venice', 'Marrakesh', 'Santorini', 'New York City', 'Iceland', 'Bali', 'Istanbul', 'Petra', 'Rio de Janeiro'],
  food: ['Paella', 'Sushi', 'Pizza', 'Croissant', 'Couscous', 'Taco', 'Curry', 'Chocolate', 'Coffee', 'Hummus', 'Ice cream', 'Tea'],
  sport: ['Association football', 'Olympic Games', 'Tennis', 'Basketball', 'Tour de France', 'Cricket', 'Surfing', 'Marathon', 'Rugby union', 'Formula One'],
  science: ['Black hole', 'Photosynthesis', 'DNA', 'Moon', 'Volcano', 'Climate change', 'Solar System', 'Dinosaur', 'Electricity', 'Vaccine', 'Rainbow'],
  history: ['Ancient Egypt', 'Roman Empire', 'French Revolution', 'Silk Road', 'Renaissance', 'Vikings', 'Industrial Revolution', 'Great Wall of China', 'Aztecs', 'Ottoman Empire'],
  culture: ['Cinema', 'Jazz', 'Leonardo da Vinci', 'Frida Kahlo', 'Flamenco', 'Bollywood', 'Manga', 'The Beatles', 'Carnival', 'Mona Lisa'],
  nature: ['Amazon rainforest', 'Elephant', 'Coral reef', 'Sahara', 'Honey bee', 'Whale', 'Mount Everest', 'Penguin', 'Baobab', 'Dolphin'],
  tech: ['Internet', 'Smartphone', 'Artificial intelligence', 'Electric car', 'Video game', 'Robot', 'Social media', 'Wikipedia', 'Satellite', 'Bicycle'],
  health: ['Sleep', 'Yoga', 'Mediterranean diet', 'Meditation', 'Running', 'Vitamin', 'Laughter', 'Breakfast', 'Walking', 'Stress (biology)'],
};

export type Article = { title: string; url: string; text: string; lang: string };

type Result = { status: number; body: unknown };

async function authorize(cfg: AccessEnv, authHeader: string | undefined): Promise<string | Result> {
  const userId = await verifyUser(cfg, authHeader);
  if (!userId) return { status: 401, body: { error: 'Connecte-toi pour lire des textes.' } };
  const usage = await fetchUsage(cfg, userId);
  if (!usage || usage.status !== 'active') return { status: 402, body: { error: 'Ton essai ou ton abonnement est terminé.' } };
  return userId;
}

async function wiki(lang: string, params: Record<string, string>): Promise<any> {
  const q = new URLSearchParams({ format: 'json', formatversion: '2', redirects: '1', ...params });
  const res = await fetch(`https://${lang}.wikipedia.org/w/api.php?${q}`, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`Wikipédia HTTP ${res.status}`);
  return res.json();
}

/** Titre de l'article équivalent dans la langue voulue (lien interlangue). */
async function titleIn(lang: string, enTitle: string): Promise<string | null> {
  if (lang === 'en') return enTitle;
  const data = await wiki('en', { action: 'query', titles: enTitle, prop: 'langlinks', lllang: lang });
  return data?.query?.pages?.[0]?.langlinks?.[0]?.title ?? null;
}

/** Début de l'article (texte brut), coupé proprement vers 280 mots. */
async function extract(lang: string, title: string): Promise<Article | null> {
  const data = await wiki(lang, { action: 'query', prop: 'extracts|info', explaintext: '1', inprop: 'url', titles: title });
  const page = data?.query?.pages?.[0];
  if (!page?.extract) return null;
  const paragraphs: string[] = [];
  let words = 0;
  for (const raw of String(page.extract).split('\n')) {
    const p = raw.replace(/[​‎‏]/g, '').replace(/\s+/g, ' ').trim();
    if (!p || /^=+.*=+$/.test(p)) continue; // lignes vides et intertitres
    if (p.split(' ').length < 8) continue; // légendes, listes très courtes
    paragraphs.push(p);
    words += p.split(' ').length;
    if (words >= 280) break;
  }
  if (words < 60) return null; // article trop court pour une lecture
  return { title: page.title, url: page.fullurl ?? `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(page.title)}`, text: paragraphs.join('\n\n'), lang };
}

export async function getArticle(cfg: AccessEnv, authHeader: string | undefined, body: Record<string, unknown>): Promise<Result> {
  const lang = typeof body.lang === 'string' && WIKI_LANGS[body.lang] ? body.lang : null;
  if (!lang) return { status: 400, body: { error: 'Pas de textes Wikipédia pour cette langue.' } };
  const who = await authorize(cfg, authHeader);
  if (typeof who !== 'string') return who;

  // Sujet libre tapé par l'élève : recherche directe dans la Wikipédia de la langue.
  if (typeof body.query === 'string' && body.query.trim()) {
    const data = await wiki(lang, { action: 'query', list: 'search', srsearch: body.query.trim().slice(0, 100), srlimit: '5' });
    for (const hit of data?.query?.search ?? []) {
      const art = await extract(lang, hit.title);
      if (art) return { status: 200, body: art };
    }
    return { status: 404, body: { error: 'Aucun texte trouvé sur ce sujet. Essaie un autre mot.' } };
  }

  const seeds = TOPICS[typeof body.topic === 'string' ? body.topic : ''] ?? TOPICS.travel;
  const exclude = new Set(Array.isArray(body.exclude) ? body.exclude.map(String) : []);
  const shuffled = [...seeds].sort(() => Math.random() - 0.5);
  for (const seed of shuffled) {
    const title = await titleIn(lang, seed);
    if (!title || exclude.has(title)) continue;
    const art = await extract(lang, title);
    if (art) return { status: 200, body: art };
  }
  return { status: 404, body: { error: 'Aucun texte disponible pour ce sujet.' } };
}

const Simplified = z.object({ text: z.string() });

export async function simplify(cfg: AccessEnv, apiKey: string, authHeader: string | undefined, body: Record<string, unknown>): Promise<Result> {
  const lang = typeof body.lang === 'string' && WIKI_LANGS[body.lang] ? body.lang : null;
  const level = typeof body.level === 'string' && CEFR[body.level] ? body.level : 'intermediate';
  const native = typeof body.native === 'string' && NATIVE_NAMES[body.native] ? body.native : 'fr';
  const text = typeof body.text === 'string' ? body.text.slice(0, 6000) : '';
  if (!lang || !text) return { status: 400, body: { error: 'Requête invalide' } };
  const who = await authorize(cfg, authHeader);
  if (typeof who !== 'string') return who;

  const client = new Anthropic({ apiKey });
  const res = await client.messages.parse({
    model: MODEL,
    max_tokens: 6000,
    output_config: { effort: 'low', format: zodOutputFormat(Simplified) },
    system:
      `You adapt real texts for language learners. Rewrite the text in ${WIKI_LANGS[lang]} at CEFR level ${CEFR[level]} ` +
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
  const lang = typeof body.lang === 'string' && WIKI_LANGS[body.lang] ? body.lang : null;
  const native = typeof body.native === 'string' && NATIVE_NAMES[body.native] ? body.native : 'fr';
  const word = typeof body.word === 'string' ? body.word.slice(0, 60) : '';
  const sentence = typeof body.sentence === 'string' ? body.sentence.slice(0, 600) : '';
  if (!lang || !word.trim()) return { status: 400, body: { error: 'Requête invalide' } };
  const who = await authorize(cfg, authHeader);
  if (typeof who !== 'string') return who;

  const client = new Anthropic({ apiKey });
  const res = await client.messages.parse({
    model: MODEL,
    max_tokens: 1500,
    output_config: { effort: 'low', format: zodOutputFormat(WordInfo) },
    system:
      `You are a bilingual ${WIKI_LANGS[lang]}–${NATIVE_NAMES[native]} dictionary for a learner. ` +
      `Give: lemma (dictionary form in ${WIKI_LANGS[lang]}), translation in ${NATIVE_NAMES[native]} matching its meaning in the sentence, ` +
      `part_of_speech in ${NATIVE_NAMES[native]}, a one-sentence explanation in ${NATIVE_NAMES[native]} (meaning in this context, ` +
      `or the grammar of this form), and a short simple example sentence in ${WIKI_LANGS[lang]}.` +
      varietyRule(lang, body.accent) +
      ' If the word belongs to another variety, say so in the explanation and give the equivalent of the learner\'s variety.',
    messages: [{ role: 'user', content: `Word: ${word}\nSentence: ${sentence}` }],
  });
  return { status: 200, body: res.parsed_output ?? { error: 'Pas d’explication pour ce mot.' } };
}
