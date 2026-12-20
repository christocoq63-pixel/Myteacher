// Où l'appli prend ses textes de lecture. Que des sources qui permettent d'adapter le texte et de s'en servir
// dans une appli payante ; la source, l'auteur s'il est demandé, le lien et la licence sont affichés sous le texte.
//
//   Vikidia              débutants : encyclopédie pour les 8-13 ans        CC BY-SA 3.0
//   VOA Learning English débutants en anglais : archives choisies          domaine public (voa.json, sans les agences)
//   Wikivoyage           thème Voyage                                      CC BY-SA 4.0
//   Global Voices        Actualité, et niveaux moyen et avancé             CC BY 3.0, auteur cité
//   Wikipédia            le reste, et quand une source n'a rien            CC BY-SA 4.0

import topicTitles from './topic-titles.json' with { type: 'json' };
import voa from './voa.json' with { type: 'json' };

// Wikimedia demande un User-Agent qui identifie l'outil (sans donnée personnelle).
const UA = 'MyTeacher/0.1 (language learning prototype)';
const WORDS = 280;

export type Article = { title: string; url: string; text: string; lang: string; source: string; license: string; licenseUrl: string | null; author?: string };
export type Wanted = { lang: string; level: string; topic: string; query: string; exclude: Set<string> };
type Source = (w: Wanted) => Promise<Article | null>;

/** Sujets → articles de départ (titres de la Wikipédia anglaise ; autres langues dans topic-titles.json). */
const TOPICS: Record<string, string[]> = {
  travel: ['Paris', 'Kyoto', 'Machu Picchu', 'Venice', 'Marrakesh', 'Santorini', 'New York City', 'Iceland', 'Bali', 'Istanbul', 'Petra', 'Rio de Janeiro', 'Lisbon', 'Mauritius', 'Prague', 'Cape Town', 'Barcelona', 'Cairo'],
  food: ['Paella', 'Sushi', 'Pizza', 'Croissant', 'Couscous', 'Taco', 'Curry', 'Chocolate', 'Coffee', 'Hummus', 'Ice cream', 'Tea', 'Bread', 'Cheese', 'Honey', 'Banana'],
  sport: ['Association football', 'Olympic Games', 'Tennis', 'Basketball', 'Tour de France', 'Cricket', 'Surfing', 'Marathon', 'Rugby union', 'Formula One', 'Judo', 'Swimming (sport)'],
  science: ['Black hole', 'Photosynthesis', 'DNA', 'Moon', 'Volcano', 'Climate change', 'Solar System', 'Dinosaur', 'Electricity', 'Vaccine', 'Rainbow', 'Earthquake', 'Mars'],
  history: ['Ancient Egypt', 'Roman Empire', 'French Revolution', 'Silk Road', 'Renaissance', 'Vikings', 'Industrial Revolution', 'Great Wall of China', 'Aztecs', 'Ottoman Empire', 'Cleopatra', 'Joan of Arc'],
  culture: ['Cinema', 'Jazz', 'Leonardo da Vinci', 'Frida Kahlo', 'Flamenco', 'Bollywood', 'Manga', 'The Beatles', 'Carnival', 'Mona Lisa', 'Vincent van Gogh', 'Eiffel Tower'],
  nature: ['Amazon rainforest', 'Elephant', 'Coral reef', 'Sahara', 'Honey bee', 'Whale', 'Mount Everest', 'Penguin', 'Baobab', 'Dolphin', 'Lion', 'Giraffe'],
  tech: ['Internet', 'Smartphone', 'Artificial intelligence', 'Electric car', 'Video game', 'Robot', 'Social media', 'Wikipedia', 'Satellite', 'Bicycle', 'Computer', 'Airplane'],
  health: ['Sleep', 'Yoga', 'Mediterranean diet', 'Meditation', 'Running', 'Vitamin', 'Laughter', 'Breakfast', 'Walking', 'Stress (biology)', 'Tooth', 'Human heart'],
};
export const TOPIC_IDS = [...Object.keys(TOPICS), 'news'];

const shuffle = <T>(list: T[]): T[] => list.map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);

async function fetchOk(url: string, retry = true): Promise<Response> {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(8000) });
  if (res.status === 429 && retry) {
    await new Promise((done) => setTimeout(done, 2000)); // trop de demandes d'un coup : un seul nouvel essai
    return fetchOk(url, false);
  }
  if (!res.ok) throw new Error(`${new URL(url).host} HTTP ${res.status}`);
  return res;
}

/** Début du texte, par paragraphes entiers, vers 280 mots ; null s'il est trop court pour une lecture. */
function opening(lines: string[]): string | null {
  const paragraphs: string[] = [];
  let words = 0;
  for (const raw of lines) {
    const p = raw.replace(/[\u200b\u200e\u200f]|<[^>]+>|\[\d+\]/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
    if (/^=+.*=+$/.test(p) || p.split(' ').length < 8) continue; // intertitres, légendes, listes très courtes
    paragraphs.push(p);
    words += p.split(' ').length;
    if (words >= WORDS) break;
  }
  return words < 60 ? null : paragraphs.join('\n\n');
}

// ─── Wikipédia, Vikidia, Wikivoyage : le même logiciel (MediaWiki) ──────────

type Wiki = { host: string; source: string; license: string; licenseUrl: string };
const CC_SA4 = { license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' };
const WIKIPEDIA: Wiki = { host: 'wikipedia.org', source: 'Wikipédia', ...CC_SA4 };
const WIKIVOYAGE: Wiki = { host: 'wikivoyage.org', source: 'Wikivoyage', ...CC_SA4 };
const VIKIDIA: Wiki = { host: 'vikidia.org', source: 'Vikidia', license: 'CC BY-SA 3.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/' };

async function query(wiki: Wiki, lang: string, params: Record<string, string>): Promise<any> {
  const q = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', redirects: '1', ...params });
  return (await (await fetchOk(`https://${lang}.${wiki.host}/w/api.php?${q}`)).json() as { query?: unknown }).query ?? {};
}

/** Titres équivalents dans la langue voulue, préparés d'avance : Wikimedia limite le nombre de demandes. */
const titlesIn = (lang: string, seeds: string[]): string[] =>
  lang === 'en' ? seeds : seeds.flatMap((s) => (topicTitles as Record<string, Record<string, string>>)[lang]?.[s] ?? []);

const texts = new Map<string, Article>(); // articles déjà lus, gardés jusqu'au prochain démarrage

async function extract(wiki: Wiki, lang: string, title: string): Promise<Article | null> {
  const key = `${lang}.${wiki.host}/${title}`;
  const known = texts.get(key);
  if (known) return known;
  const { pages } = await query(wiki, lang, { prop: 'extracts|info|pageprops', ppprop: 'disambiguation', explaintext: '1', inprop: 'url', titles: title });
  const page = pages?.[0];
  if (!page?.extract || page.pageprops?.disambiguation !== undefined) return null;
  const text = opening(String(page.extract).split('\n'));
  const { host: _, ...credit } = wiki;
  if (text === null) return null;
  const art = { title: page.title, url: page.fullurl ?? `https://${lang}.${wiki.host}/wiki/${encodeURIComponent(page.title)}`, text, lang, ...credit };
  if (texts.size > 500) texts.clear();
  texts.set(key, art);
  return art;
}

function fromWiki(wiki: Wiki): Source {
  return async ({ lang, topic, query: asked, exclude }) => {
    let names: string[];
    if (asked) {
      const { search = [] } = await query(wiki, lang, { list: 'search', srsearch: asked, srlimit: '5' });
      names = search.map((hit: any) => hit.title);
    } else {
      names = titlesIn(lang, TOPICS[topic] ?? []);
      if (wiki !== WIKIPEDIA && names.length) {
        // Un petit wiki n'a pas tous les articles : on ne garde que ceux qui ont assez de texte.
        const { pages = [] } = await query(wiki, lang, { titles: names.join('|'), prop: 'info' });
        names = pages.filter((p: any) => !p.missing && p.length > 1200).map((p: any) => p.title);
      }
      names = shuffle(names).filter((x) => !exclude.has(x)).slice(0, 4);
    }
    for (const title of names) {
      const art = await extract(wiki, lang, title);
      if (art && !exclude.has(art.title)) return art;
    }
    return null;
  };
}

// ─── Global Voices (WordPress) ──────────────────────────────────────────────

const GV_CATEGORIES: Record<string, string[]> = {
  news: ['arts-culture', 'food', 'music', 'sport', 'travel', 'environment', 'technology', 'science', 'education', 'language', 'literature', 'film', 'youth', 'good-news', 'history'],
  food: ['food'], sport: ['sport'], science: ['science'], history: ['history'],
  culture: ['arts-culture', 'music', 'film', 'literature'], nature: ['environment'], tech: ['technology'], health: ['health'],
};
// Trop dur pour une leçon de langue.
const GV_AVOID = ['war-conflict', 'disaster', 'refugees', 'humanitarian-response', 'protest', 'censorship', 'breaking-news', 'human-rights', 'law', 'politics', 'governance', 'elections', 'freedom-of-speech', 'international-relations'];
// Article repris d'un autre média : la licence de Global Voices ne le couvre pas forcément.
const GV_REPRINT = /original|initialement|à l.origine|origin(e|ariamente)|partner|partena|parcer|alleanza|republi|repubbl|reprodu|repris|first published|written by .* for |scritto da|الأصل|شراكة|إعادة نشر|كُ?تب هذا|نُ?شر هذا/i;
const NEWS_YEARS = 2;
const GV_HOST = (lang: string) => (lang === 'en' ? 'globalvoices.org' : `${lang}.globalvoices.org`);
const gvIds = new Map<string, Map<string, number>>(); // rubrique → numéro, différent dans chaque langue

async function categoryIds(lang: string): Promise<Map<string, number>> {
  const known = gvIds.get(lang);
  if (known) return known;
  const slugs = [...new Set([...Object.values(GV_CATEGORIES).flat(), ...GV_AVOID])].join(',');
  const list = (await (await fetchOk(`https://${GV_HOST(lang)}/wp-json/wp/v2/categories?per_page=100&_fields=id,slug&slug=${slugs}`)).json()) as { id: number; slug: string }[];
  const ids = new Map(list.map((c) => [c.slug, c.id]));
  gvIds.set(lang, ids);
  return ids;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', laquo: '«', raquo: '»', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”' };
const decode = (s: string) =>
  s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (all, dec, hex, name) => (dec ? String.fromCodePoint(Number(dec)) : hex ? String.fromCodePoint(parseInt(hex, 16)) : (ENTITIES[name] ?? all)));
const plain = (html: string) => decode(html.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

const globalVoices: Source = async ({ lang, topic, query: asked, exclude }) => {
  const base = `https://${GV_HOST(lang)}/wp-json/wp/v2/posts`;
  const ids = await categoryIds(lang);
  const pick = (slugs: string[]) => slugs.flatMap((s) => ids.get(s) ?? []).join(',');
  const q = new URLSearchParams({ per_page: topic === 'news' ? '30' : '60', _fields: 'id,title', categories_exclude: pick(GV_AVOID) });
  if (topic === 'news' && !asked) q.set('after', new Date(Date.now() - NEWS_YEARS * 365 * 86_400_000).toISOString().slice(0, 19));
  if (asked) q.set('search', asked);
  else {
    const wanted = pick(GV_CATEGORIES[topic] ?? []);
    if (!wanted) return null;
    q.set('categories', wanted);
  }
  const posts = (await (await fetchOk(`${base}?${q}`)).json()) as { id: number; title: { rendered: string } }[];
  const fresh = posts.filter((p) => !exclude.has(plain(p.title.rendered)));
  for (const { id } of (asked ? fresh : shuffle(fresh)).slice(0, 6)) {
    const post = (await (await fetchOk(`${base}/${id}?_fields=link,title,content`)).json()) as { link: string; title: { rendered: string }; content: { rendered: string } };
    // Paragraphes du texte seulement : ni légendes, ni tweets ou citations recopiées d'ailleurs.
    const html = post.content.rendered.replace(/<(blockquote|figure|script|style|aside)\b[\s\S]*?<\/\1>/gi, '').replace(/<p[^>]*wp-caption-text[\s\S]*?<\/p>/gi, '');
    const body = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => m[1]).filter((p) => plain(p));
    // Avant le texte : notes de la rédaction, en italique ou entre crochets.
    if ([...body.slice(0, 3), ...body.slice(-2)].some((p) => plain(p).split(' ').length < 90 && GV_REPRINT.test(plain(p)))) continue;
    const text = opening(body.filter((p, i) => i > 2 || !/^\s*(<(em|i)\b|\[)|Global Voices|غلوبال|جلوبال|^\s*(<[^>]+>)*editor.s note/i.test(p.trim())).map(plain));
    if (!text) continue;
    // La licence demande le nom de l'auteur : sans lui, on prend un autre article.
    const author = decode((await (await fetchOk(post.link)).text()).match(/<meta name="author" content="([^"]+)"/)?.[1] ?? '');
    if (author && author !== 'Guest Contributor') return { title: plain(post.title.rendered), url: post.link, text, lang, source: 'Global Voices', author, license: 'CC BY 3.0', licenseUrl: 'https://creativecommons.org/licenses/by/3.0/' };
  }
  return null;
};

// ─── VOA Learning English : archives gardées ici, le site n'est plus alimenté ─

const voaArchive: Source = async ({ topic, exclude }) => {
  const [a] = shuffle((voa as { topic: string; title: string; url: string; text: string }[]).filter((x) => x.topic === topic && !exclude.has(x.title)));
  return a ? { title: a.title, url: a.url, text: a.text, lang: 'en', source: 'VOA Learning English', license: 'domaine public', licenseUrl: null } : null;
};

// ─── Choix de la source ─────────────────────────────────────────────────────

const wikipedia = fromWiki(WIKIPEDIA);
const wikivoyage = fromWiki(WIKIVOYAGE);
const vikidia = fromWiki(VIKIDIA);
const VIKIDIA_LANGS = ['fr', 'it', 'es', 'en', 'pt']; // presque vide en allemand et en arabe
const VOYAGE_LANGS = ['en', 'de', 'it', 'fr', 'pt', 'es'];
export const NEWS_LANGS = ['en', 'es', 'fr', 'it', 'pt', 'ar']; // l'édition allemande s'est arrêtée en 2025

/** Les sources à essayer, dans l'ordre, pour cet élève et ce sujet. */
export function sourcesFor({ lang, level, topic, query: asked }: Wanted): Source[] {
  const beginner = level === 'beginner';
  const news = NEWS_LANGS.includes(lang) ? [globalVoices] : [];
  const easy = beginner && VIKIDIA_LANGS.includes(lang) ? [vikidia] : [];
  if (asked) return [...easy, wikipedia, ...news];
  if (topic === 'news') return news;
  if (topic === 'travel') return [...(VOYAGE_LANGS.includes(lang) ? [wikivoyage] : []), wikipedia];
  if (beginner) return [...(lang === 'en' ? shuffle([voaArchive, vikidia]) : easy), wikipedia];
  return shuffle([...news, wikipedia]);
}

/** Un texte, ou null si aucune source n'en a. Une source en panne ne bloque pas les autres. */
export async function findArticle(wanted: Wanted): Promise<Article | null> {
  let failure: unknown = null;
  for (const source of sourcesFor(wanted)) {
    try {
      const art = await source(wanted);
      if (art) return art;
    } catch (e) {
      failure = e;
      console.error('lecture', (e as Error).message);
    }
  }
  if (failure) throw failure;
  return null;
}
