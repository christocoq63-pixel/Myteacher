// Lecture de vrais textes (sources : voir server/sources.ts) par sujet, version simplifiée au niveau
// de l'élève, mots cliquables et lexique personnel (reprise du lecteur de MonProf).
import { Icon } from './Icon';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { authHeaders, supabase } from './auth';
import { useReadAloud } from './readAloud';
import { useStudyTime } from './studyTime';
import { low, t } from './i18n';

const TOPICS: { id: string; label: string }[] = [
  { id: 'news', label: 'Actualité' },
  { id: 'travel', label: 'Voyage' },
  { id: 'food', label: 'Cuisine' },
  { id: 'culture', label: 'Culture' },
  { id: 'history', label: 'Histoire' },
  { id: 'science', label: 'Sciences' },
  { id: 'nature', label: 'Nature' },
  { id: 'sport', label: 'Sport' },
  { id: 'tech', label: 'Technologie' },
  { id: 'health', label: 'Santé' },
];

type Article = { title: string; url: string; text: string; lang: string; source: string; license: string; licenseUrl: string | null; author?: string };
type WordInfo = { lemma: string; translation: string; part_of_speech: string; explanation: string; example: string };
type Picked = { word: string; sentence: string; info: WordInfo | null; error?: string; saved?: 'ok' | 'dup' | 'removed'; savedId?: number };
type LexEntry = { id: number; word: string; translation: string; explanation: string | null; example: string | null; created_at: string };

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(t(data.error || `HTTP ${res.status}`));
  return data as T;
}

const WORD_RE = /(\p{L}[\p{L}\p{M}'’-]*)/u;
const SENTENCE_RE = /(?<=[.!?؟。])\s+/u;

/** Paragraphe → phrases → mots cliquables. */
function ClickableText({ paragraphs, active, onWord }: { paragraphs: string[]; active?: number; onWord: (word: string, sentence: string) => void }) {
  return (
    <>
      {paragraphs.map((para, pi) => (
        <p key={pi} dir="auto" className={pi === active ? 'reading-now' : undefined}>
          {para.split(SENTENCE_RE).map((sentence, si) => (
            <Fragment key={si}>
              {sentence.split(WORD_RE).map((part, i) =>
                i % 2 === 1 ? (
                  <span key={i} className="word" role="button" tabIndex={0} onClick={() => onWord(part, sentence)}
                    onKeyDown={(e) => e.key === 'Enter' && onWord(part, sentence)}>
                    {part}
                  </span>
                ) : (
                  part
                ),
              )}{' '}
            </Fragment>
          ))}
        </p>
      ))}
    </>
  );
}

type Props = {
  lang: string;
  accent: string;
  langLabel: string;
  level: string;
  native: string;
  teacherName: string;
  teacher: string;
  tts: string;
  speed: string;
  canTalk: boolean; // faux si l'essai ou l'abonnement ne permet plus de cours
  onDiscuss: (reading: { title: string; text: string }) => void;
  onBack: () => void;
};

// Un texte compte comme « lu » si l'élève y a passé un peu de temps et en a atteint la fin.
const MIN_READ_MS = 20_000;

// Le texte envoyé au prof est borné : on coupe à la fin d'une phrase.
function excerpt(text: string, max = 2400): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('.\n'), cut.lastIndexOf('。'));
  return end > max / 2 ? cut.slice(0, end + 1) : cut;
}

export function ReaderScreen({ lang, accent, langLabel, level, native, teacherName, teacher, tts, speed, canTalk, onDiscuss, onBack }: Props) {
  useStudyTime('reading', lang);
  const [tab, setTab] = useState<'read' | 'lexicon'>('read');
  const [article, setArticle] = useState<Article | null>(null);
  const [simple, setSimple] = useState<string | null>(null);
  const [mode, setMode] = useState<'original' | 'simple'>('original');
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [lastTopic, setLastTopic] = useState<string | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [seen, setSeen] = useState<string[]>([]);

  const load = useCallback(
    async (req: { topic?: string; query?: string }) => {
      setLoading(t('Je cherche un texte…'));
      setError(null);
      setPicked(null);
      try {
        const art = await post<Article>('/api/reader/article', { lang, level, ...req, exclude: seen });
        setArticle(art);
        setSimple(null);
        setMode('original');
        setSeen((s) => [...s.slice(-30), art.title]);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(null);
      }
    },
    [lang, level, seen],
  );

  const showSimple = async () => {
    if (!article) return;
    setMode('simple');
    if (simple) return;
    setLoading(t('Je réécris le texte à ton niveau…'));
    try {
      const r = await post<{ text: string }>('/api/reader/simplify', { lang, accent, level, native, title: article.title, text: article.text });
      setSimple(r.text);
    } catch (e) {
      setError((e as Error).message);
      setMode('original');
    } finally {
      setLoading(null);
    }
  };

  // Chaque mot touché est enregistré automatiquement dans le lexique
  // (un bouton permet de le retirer s'il était déjà connu).
  const save = async (word: string, sentence: string, info: WordInfo) => {
    if (!supabase) return;
    const { data, error: err } = await supabase
      .from('lexicon')
      .insert({
        lang,
        word: info.lemma || word,
        translation: info.translation,
        explanation: info.explanation,
        example: info.example,
        context: sentence,
        source_url: article?.url ?? null,
      })
      .select('id')
      .single();
    setPicked((p) =>
      p && p.word === word
        ? err
          ? err.code === '23505'
            ? { ...p, saved: 'dup' }
            : { ...p, error: t('Pas enregistré dans le lexique : {erreur}', { erreur: err.message }) }
          : { ...p, saved: 'ok', savedId: (data as { id: number }).id }
        : p,
    );
  };

  const unsave = async () => {
    if (!supabase || !picked?.savedId) return;
    const { error: err } = await supabase.from('lexicon').delete().eq('id', picked.savedId);
    if (!err) setPicked((p) => (p ? { ...p, saved: 'removed', savedId: undefined } : p));
  };

  const onWord = async (word: string, sentence: string) => {
    setPicked({ word, sentence, info: null });
    try {
      const info = await post<WordInfo>('/api/reader/word', { lang, accent, native, word, sentence });
      setPicked((p) => (p && p.word === word ? { ...p, info } : p));
      void save(word, sentence, info);
    } catch (e) {
      setPicked((p) => (p && p.word === word ? { ...p, error: (e as Error).message } : p));
    }
  };

  const text = mode === 'simple' && simple ? simple : article?.text;
  const paragraphs = useMemo(() => (text ? text.split(/\n\n+/).map((p) => p.trim()).filter(Boolean) : []), [text]);
  const voice = useMemo(() => ({ lang, accent, teacher, tts, speed }), [lang, accent, teacher, tts, speed]);
  const aloud = useReadAloud(voice, paragraphs);

  // Textes lus : enregistrés une fois chacun, pour que le prof puisse en reparler.
  const endRef = useRef<HTMLParagraphElement>(null);
  const recorded = useRef<Article | null>(null);
  const recordRead = useCallback((art: Article) => {
    if (!supabase || recorded.current === art) return;
    recorded.current = art;
    void supabase
      .from('reading_history')
      .insert({ lang: art.lang, title: art.title.slice(0, 200), url: art.url.slice(0, 500), excerpt: excerpt(art.text, 600) })
      .then(({ error: err }) => err && console.warn('Lecture non enregistrée', err.message));
  }, []);
  const heardAll = aloud.state !== null && aloud.state.index === paragraphs.length - 1;
  useEffect(() => {
    if (article && heardAll) recordRead(article);
  }, [article, heardAll, recordRead]);
  useEffect(() => {
    if (!article) return;
    const openedAt = Date.now();
    const timer = setInterval(() => {
      const end = endRef.current?.getBoundingClientRect();
      if (!end || document.hidden || Date.now() - openedAt < MIN_READ_MS || end.top > window.innerHeight) return;
      recordRead(article);
      clearInterval(timer);
    }, 2000);
    return () => clearInterval(timer);
  }, [article, recordRead]);

  return (
    <main className="setup reader">
      <header className="account">
        <button className="ghost" onClick={onBack}>{t('← Retour')}</button>
      </header>
      <h1>{t('Lecture')} <small>{langLabel}</small></h1>

      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'read'} className={tab === 'read' ? 'tab on' : 'tab'} onClick={() => setTab('read')}>{t('Lire')}</button>
        <button role="tab" aria-selected={tab === 'lexicon'} className={tab === 'lexicon' ? 'tab on' : 'tab'} onClick={() => setTab('lexicon')}>{t('Mon lexique')}</button>
      </div>

      {tab === 'lexicon' ? (
        <Lexicon lang={lang} />
      ) : (
        <>
          <div className="topics">
            {TOPICS.filter((x) => x.id !== 'news' || lang !== 'de').map((x) => (
              <button key={x.id} className={lastTopic === x.id ? 'chip on' : 'chip'} disabled={Boolean(loading)}
                onClick={() => { setLastTopic(x.id); void load({ topic: x.id }); }}>
                {t(x.label)}
              </button>
            ))}
          </div>
          <form className="search" onSubmit={(e) => { e.preventDefault(); if (query.trim()) { setLastTopic(null); void load({ query }); } }}>
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Ou un sujet précis, en {langue}', { langue: low(langLabel) })} />
            <button className="secondary" disabled={Boolean(loading) || !query.trim()}>{t('Chercher')}</button>
          </form>

          {error && <p className="card warn">{error}</p>}
          {loading && <p className="card">{loading}</p>}
          {!article && !loading && !error && <p className="card">{t('Choisis un sujet : tu liras un vrai texte en {langue}. Touche un mot pour sa traduction : il s’ajoute tout seul à ton lexique.', { langue: low(langLabel) })}</p>}

          {article && (
            <article className="card text">
              <h2 dir="auto">{article.title}</h2>
              <div className="modes">
                <button className={mode === 'original' ? 'chip on' : 'chip'} onClick={() => setMode('original')}>{t('Texte original')}</button>
                <button className={mode === 'simple' ? 'chip on' : 'chip'} onClick={() => void showSimple()} disabled={Boolean(loading)}>{t('Version simplifiée')}</button>
              </div>
              <div className="read-aloud">
                {!aloud.state ? (
                  <button className="secondary" onClick={() => void aloud.playFrom(0)} disabled={!paragraphs.length}>
                    <Icon name="sound" />{t('Écouter le texte lu par {prof}', { prof: teacherName })}
                  </button>
                ) : (
                  <>
                    {aloud.state.paused ? (
                      <button className="secondary" onClick={aloud.resume}><Icon name="play" />{t('Reprendre')}</button>
                    ) : (
                      <button className="secondary" onClick={aloud.pause} disabled={aloud.state.loading}><Icon name="pause" />{t('Pause')}</button>
                    )}
                    <button className="secondary" onClick={aloud.stop}><Icon name="stop" />{t('Arrêter')}</button>
                    <span className="muted">
                      {aloud.state.loading ? t('Préparation de la voix…') : t('Paragraphe {n} / {total}', { n: aloud.state.index + 1, total: paragraphs.length })}
                    </span>
                  </>
                )}
                {aloud.error && <p className="warn">{aloud.error}</p>}
              </div>
              {text && <ClickableText paragraphs={paragraphs} active={aloud.state?.index} onWord={(w, s) => void onWord(w, s)} />}
              <p className="source" ref={endRef}>
                {mode === 'simple' ? t('Adapté de ') : t('Extrait de ')}
                <a href={article.url} target="_blank" rel="noreferrer">« {article.title} »</a>{article.author && `, ${article.author}`}, {article.source === 'Wikipédia' ? t('Wikipédia') : article.source} —{' '}
                {article.licenseUrl ? <>{t('licence')} <a href={article.licenseUrl} target="_blank" rel="noreferrer">{article.license}</a></> : t('domaine public')}
              </p>
              <div className="discuss">
                <p>{t('Tu as fini ? Parle de ce texte avec ton prof : questions sur le texte, ton avis, et les mots du texte à réutiliser.')}</p>
                <button className="start" disabled={!canTalk || !text} onClick={() => { aloud.stop(); recordRead(article); if (text) onDiscuss({ title: article.title, text: excerpt(text) }); }}>
                  <Icon name="chat" />{t('Discuter de ce texte avec {prof}', { prof: teacherName })}
                </button>
              </div>
              {lastTopic && <button className="secondary" onClick={() => void load({ topic: lastTopic })} disabled={Boolean(loading)}>{t('Un autre texte sur ce sujet')}</button>}
            </article>
          )}

          {picked && (
            <aside className="word-card" role="dialog" aria-label={picked.word}>
              <button className="close ghost" onClick={() => setPicked(null)} aria-label={t('Fermer')}><Icon name="close" /></button>
              <h3 dir="auto">{picked.info?.lemma || picked.word}</h3>
              {picked.error && <p className="warn">{picked.error}</p>}
              {!picked.info && !picked.error && <p>…</p>}
              {picked.info && (
                <>
                  <p><b>{picked.info.translation}</b> <small>{picked.info.part_of_speech}</small></p>
                  <p>{picked.info.explanation}</p>
                  <p className="example" dir="auto">« {picked.info.example} »</p>
                  {picked.saved === 'ok' && (
                    <p className="saved">
                      {t('✓ Ajouté à ton lexique')}{' '}
                      <button className="link" onClick={() => void unsave()}>{t('Retirer')}</button>
                    </p>
                  )}
                  {picked.saved === 'dup' && <p className="saved">{t('✓ Déjà dans ton lexique')}</p>}
                  {picked.saved === 'removed' && <p className="saved muted">{t('Retiré du lexique')}</p>}
                </>
              )}
            </aside>
          )}
        </>
      )}
    </main>
  );
}

function Lexicon({ lang }: { lang: string }) {
  const [items, setItems] = useState<LexEntry[] | null>(null);
  useEffect(() => {
    if (!supabase) return;
    void supabase
      .from('lexicon')
      .select('id,word,translation,explanation,example,created_at')
      .eq('lang', lang)
      .order('created_at', { ascending: false })
      .then(({ data }) => setItems((data as LexEntry[] | null) ?? []));
  }, [lang]);

  const remove = async (id: number) => {
    if (!supabase) return;
    await supabase.from('lexicon').delete().eq('id', id);
    setItems((list) => list?.filter((x) => x.id !== id) ?? null);
  };

  if (items === null) return <p className="card">{t('Chargement…')}</p>;
  if (items.length === 0) return <p className="card">{t('Ton lexique est vide. Pendant la lecture, touche un mot : il s’ajoute ici tout seul.')}</p>;
  return (
    <ul className="lexicon">
      {items.map((x) => (
        <li key={x.id} className="card">
          <div>
            <b dir="auto">{x.word}</b> — {x.translation}
            {x.example && <p className="example" dir="auto">« {x.example} »</p>}
          </div>
          <button className="ghost" onClick={() => void remove(x.id)} aria-label={t('Supprimer {mot}', { mot: x.word })}><Icon name="trash" /></button>
        </li>
      ))}
    </ul>
  );
}
