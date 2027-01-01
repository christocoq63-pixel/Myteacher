// Exercices ciblés sur les fautes relevées pendant les cours (reprise de MonProf).
import { useEffect, useState } from 'react';
import { authHeaders, supabase } from './auth';
import { CATEGORY_LABELS } from './categories';
import { DictateInput } from './Dictate';
import { useStudyTime } from './studyTime';
import { hint } from './vocabulary';
import { low, rich, t } from './i18n';

type Exercise = {
  type: 'fill_blank' | 'transform' | 'translate';
  category: string;
  instruction: string;
  prompt: string;
  answer: string;
  explanation: string;
};
type Verdict = { correct: boolean; feedback: string };
type Mistake = { prompt: string; answer: string; expected: string };

const TYPE_LABELS: Record<Exercise['type'], string> = {
  fill_blank: 'Texte à trous',
  transform: 'Transformation',
  translate: 'Traduction',
};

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

type Props = { lang: string; accent: string; langLabel: string; native: string; onBack: () => void };

export function ExercisesScreen({ lang, accent, langLabel, native, onBack }: Props) {
  useStudyTime('exercises', lang);
  const [exercises, setExercises] = useState<Exercise[] | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState('');
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [firstTry, setFirstTry] = useState<string | null>(null); // première réponse, fausse : il reste un essai
  const [dictating, setDictating] = useState(false);
  const [checking, setChecking] = useState(false);
  const [score, setScore] = useState(0);
  const [mistakes, setMistakes] = useState<Mistake[]>([]); // le prof en reparlera au prochain cours
  const [round, setRound] = useState(0);

  useEffect(() => {
    let cancelled = false;
    post<{ exercises: Exercise[]; categories: string[] }>('/api/exercises', { lang, accent, native })
      .then((data) => {
        if (cancelled) return;
        setExercises(data.exercises);
        setCategories(data.categories);
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [lang, accent, native, round]);

  const done = exercises !== null && exercises.length > 0 && index >= exercises.length;

  // Score enregistré à la fin de la série (table exercise_sessions).
  useEffect(() => {
    if (!done || !exercises || !supabase) return;
    const db = supabase;
    const row = { lang, score, total: exercises.length, categories };
    void (async () => {
      const { error: e } = await db.from('exercise_sessions').insert({ ...row, mistakes });
      // Colonne « mistakes » absente (script 006 pas encore exécuté) : on garde au moins le score.
      if (e) await db.from('exercise_sessions').insert(row);
    })();
  }, [done]); // eslint-disable-line react-hooks/exhaustive-deps

  const restart = () => {
    setExercises(null);
    setError(null);
    setIndex(0);
    setScore(0);
    setMistakes([]);
    setAnswer('');
    setFirstTry(null);
    setVerdict(null);
    setRound((r) => r + 1);
  };

  const check = async () => {
    if (!exercises || dictating || !answer.trim()) return;
    setChecking(true);
    try {
      const v = await post<Verdict>('/api/exercises/check', { lang, accent, native, exercise: exercises[index], answer });
      if (!v.correct && firstTry === null) {
        setFirstTry(answer);
        setAnswer('');
        return;
      }
      setVerdict(v);
      if (v.correct) setScore((s) => s + 1);
      else {
        const ex = exercises[index];
        setMistakes((m) => [...m, { prompt: ex.prompt.slice(0, 200), answer: answer.slice(0, 200), expected: ex.answer.slice(0, 200) }]);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setChecking(false);
    }
  };

  const next = () => {
    setIndex((i) => i + 1);
    setAnswer('');
    setFirstTry(null);
    setVerdict(null);
  };

  return (
    <main className="setup exercises">
      <header className="account">
        <button className="ghost" onClick={onBack}>{t('← Retour')}</button>
      </header>
      <h1>{t('Exercices')} <small>{langLabel}</small></h1>

      {error && <p className="card warn">{error}</p>}

      {!error && exercises === null && (
        <p className="card">{t('Je prépare des exercices sur tes fautes récentes…')}</p>
      )}

      {exercises?.length === 0 && (
        <p className="card">
          {t('Pas encore de fautes enregistrées en {langue}. Fais un cours : le prof note tes erreurs pendant que tu parles, et tes exercices apparaîtront ici.', { langue: low(langLabel) })}
        </p>
      )}

      {exercises && exercises.length > 0 && !done && (
        <section className="exercise card">
          <p className="ex-meta">
            {index + 1} / {exercises.length} · {t(TYPE_LABELS[exercises[index].type])} ·{' '}
            {t(CATEGORY_LABELS[exercises[index].category] ?? exercises[index].category)}
          </p>
          <p className="ex-instruction">{exercises[index].instruction}</p>
          <p className="ex-prompt" dir="auto">{exercises[index].prompt}</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (verdict) next();
              else void check();
            }}
          >
            <DictateInput
              key={`${index}-${firstTry === null ? 1 : 2}`}
              value={answer}
              onValue={setAnswer}
              onBusy={setDictating}
              sentence={exercises[index].type === 'fill_blank' ? exercises[index].prompt : undefined}
              placeholder={t('Ta réponse')}
              disabled={Boolean(verdict) || checking}
              autoFocus
              lang={lang}
              dir="auto"
              autoCapitalize="off"
              autoComplete="off"
              spellCheck={false}
            />
            {!verdict ? (
              <button key="check" className="start" disabled={checking || dictating || !answer.trim()}>
                {checking ? t('Vérification…') : firstTry === null ? t('Vérifier') : t('Vérifier mon 2e essai')}
              </button>
            ) : (
              // key : nouveau bouton → il prend le focus, et Entrée passe à la suite
              <button key="next" className="start" autoFocus>
                {index + 1 < exercises.length ? t('Suivant') : t('Voir mon score')}
              </button>
            )}
          </form>
          {!verdict && firstTry !== null && (
            <div className="verdict retry" role="status">
              <b>{t('Pas encore. Il te reste un essai.')}</b>
              <p>{t('Ta réponse : « {mot} ».', { mot: firstTry })}</p>
              <p>{rich('Indice : {mot}', { mot: <span dir="auto" lang={lang}>{hint(exercises[index].answer)}</span> })}</p>
            </div>
          )}
          {verdict && (
            <div className={verdict.correct ? 'verdict ok' : 'verdict ko'}>
              <b>{verdict.correct ? (firstTry === null ? t('Bravo !') : t('Bravo, trouvé au 2e essai !')) : t('Réponse attendue : {mot}', { mot: exercises[index].answer })}</b>
              {verdict.feedback && <p>{verdict.feedback}</p>}
              <p className="ex-rule">{exercises[index].explanation}</p>
            </div>
          )}
        </section>
      )}

      {done && exercises && (
        <section className="card exercise">
          <h2>
            {score} / {exercises.length}
          </h2>
          <p>
            {score === exercises.length
              ? t('Parfait ! Ces règles sont acquises.')
              : t('Continue : refais une série, ou parle avec ton prof pour pratiquer.')}
          </p>
          <button className="start" onClick={restart}>{t('Nouvelle série')}</button>
        </section>
      )}
    </main>
  );
}
