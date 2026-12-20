// Vocabulaire et expressions : séries préparées à l'avance, selon la langue et le niveau.
//   1. Découvrir   : une carte par mot (son, sens, exemple) ;
//   2. Comprendre  : retrouver la bonne définition ;
//   3. Utiliser    : écrire le mot dans une phrase ; un mot raté revient à la fin.
// Chaque question donne droit à 2 essais.
// Les mots reviennent ensuite en révision à intervalles croissants, et le prof les fait réutiliser en cours.
import { Icon } from './Icon';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { DictateInput } from './Dictate';
import { playText, type VoiceParams } from './readAloud';
import { useStudyTime } from './studyTime';
import {
  dueItems, hint, isRight, loadVocab, nextProgress, saveProgress, saveResult, shuffle,
  type Progress, type VocabData, type VocabItem, type VocabSet,
} from './vocabulary';
import { low, t } from './i18n';

const MAX_REVIEW = 15;

type Props = {
  langLabel: string;
  level: string;
  levelLabel: string;
  native: string;
  teacherName: string;
  voice: VoiceParams;
  canTalk: boolean;
  onTalk: () => void;
  onBack: () => void;
};
type Run = { set: VocabSet | null; items: VocabItem[] }; // set null = révision

export function VocabularyScreen({ langLabel, level, levelLabel, native, teacherName, voice, canTalk, onTalk, onBack }: Props) {
  useStudyTime('vocabulary', voice.lang);
  const [data, setData] = useState<VocabData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState<'word' | 'expression'>('word');
  const [run, setRun] = useState<Run | null>(null);

  const load = useCallback(() => {
    loadVocab(voice.lang, level).then(setData, (e: Error) => setError(e.message));
  }, [voice.lang, level]);
  useEffect(load, [load]);

  const due = useMemo(() => (data ? dueItems(data) : []), [data]);

  if (run && data) {
    return (
      <Practice
        run={run}
        progress={data.progress}
        native={native}
        voice={voice}
        teacherName={teacherName}
        canTalk={canTalk}
        onTalk={onTalk}
        onQuit={() => {
          setRun(null);
          load();
        }}
      />
    );
  }

  // Un niveau peut n'avoir que des expressions (ou que des mots) : pas d'onglet vide.
  const both = data?.sets.some((s) => s.kind === 'word') && data.sets.some((s) => s.kind === 'expression');
  const sets = data?.sets.filter((s) => !both || s.kind === kind) ?? [];
  return (
    <main className="setup vocabulary">
      <header className="account">
        <button className="ghost" onClick={onBack}>{t('← Retour')}</button>
      </header>
      <h1>{t('Vocabulaire')} <small>{langLabel}</small></h1>
      {error && <p className="card warn">{error}</p>}
      {!data && !error && <p className="card">{t('Chargement…')}</p>}
      {data && data.sets.length === 0 && (
        <p className="card">{t('Pas encore de séries en {langue} pour le niveau « {niveau} ». Elles arrivent.', { langue: low(langLabel), niveau: levelLabel })}</p>
      )}
      {data && data.sets.length > 0 && (
        <>
          <p className="lead">{t('Apprends les mots ici : {prof} te les fera réutiliser pendant les cours.', { prof: teacherName })}</p>
          {due.length > 0 && (
            <button className="start" onClick={() => setRun({ set: null, items: shuffle(due.slice(0, MAX_REVIEW)) })}>
              <Icon name="repeat" />{due.length > 1 ? t('Réviser {n} mots', { n: Math.min(due.length, MAX_REVIEW) }) : t('Réviser 1 mot')}
            </button>
          )}
          {both && <div className="tabs" role="tablist">
            <button role="tab" aria-selected={kind === 'word'} className={kind === 'word' ? 'tab on' : 'tab'} onClick={() => setKind('word')}>{t('Mots')}</button>
            <button role="tab" aria-selected={kind === 'expression'} className={kind === 'expression' ? 'tab on' : 'tab'} onClick={() => setKind('expression')}>{t('Expressions')}</button>
          </div>}
          <ul className="scenario-list">
            {sets.map((s) => {
              const best = data.best.get(s.id);
              const used = s.vocab_items.filter((i) => (data.progress.get(i.id)?.used_count ?? 0) > 0).length;
              return (
                <li key={s.id}>
                  <button className="scenario-card" onClick={() => setRun({ set: s, items: s.vocab_items })}>
                    <span className="scenario-emoji" aria-hidden><Icon name={best ? 'check' : 'words'} /></span>
                    <span>
                      <b>{t(s.title)}</b>
                      <small>
                        {t(LEVEL_NAMES[s.level] ?? s.level)} · {s.kind === 'word' ? t('{n} mots', { n: s.vocab_items.length }) : t('{n} expressions', { n: s.vocab_items.length })}
                        {best && t(' · meilleur score {score}', { score: `${best.score}/${best.total}` })}
                        {used > 0 && t(' · déjà employés en cours : {n}', { n: used })}
                      </small>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </main>
  );
}

/** Débutants : « niveau 1 » parle plus que « A1 ». */
const LEVEL_NAMES: Record<string, string> = { A1: 'Niveau 1 (A1)', A2: 'Niveau 2 (A2)' };

type Step =
  | { type: 'card'; item: VocabItem }
  | { type: 'choice'; item: VocabItem; options: string[] }
  | { type: 'write'; item: VocabItem; retry?: boolean };

function buildSteps({ set, items }: Run): Step[] {
  const write: Step[] = shuffle(items).map((item) => ({ type: 'write', item }));
  if (!set) return write;
  return [
    ...items.map((item): Step => ({ type: 'card', item })),
    ...shuffle(items).map((item): Step => {
      const others = shuffle(items.filter((i) => i.id !== item.id)).slice(0, 3);
      return { type: 'choice', item, options: shuffle([item, ...others]).map((i) => i.definition) };
    }),
    ...write,
  ];
}

const STEP_LABELS: Record<Step['type'], string> = { card: 'Découvrir', choice: 'Comprendre', write: 'Utiliser' };

function Practice({ run, progress, native, voice, teacherName, canTalk, onTalk, onQuit }: {
  run: Run;
  progress: Map<string, Progress>;
  native: string;
  voice: VoiceParams;
  teacherName: string;
  canTalk: boolean;
  onTalk: () => void;
  onQuit: () => void;
}) {
  const [steps, setSteps] = useState<Step[]>(() => buildSteps(run));
  const [index, setIndex] = useState(0);
  const [given, setGiven] = useState('');
  const [dictating, setDictating] = useState(false);
  const [verdict, setVerdict] = useState<boolean | null>(null);
  const [firstTry, setFirstTry] = useState<string | null>(null); // première réponse, fausse : il reste un essai
  const [score, setScore] = useState(0);
  const [missed, setMissed] = useState<VocabItem[]>([]);
  const total = run.items.length * (run.set ? 2 : 1); // les cartes et les rattrapages ne comptent pas
  const step = steps[index] as Step | undefined;

  const answer = (value: string) => {
    if (!step || step.type === 'card' || verdict !== null || !value.trim()) return;
    const right = step.type === 'choice' ? value === step.item.definition : isRight(step.item, value);
    if (!right && firstTry === null) {
      setFirstTry(value);
      setGiven('');
      return;
    }
    setGiven(value);
    setVerdict(right);
    const item = step.item;
    const counts = step.type === 'choice' || !step.retry;
    if (right && counts) setScore((s) => s + 1);
    if (!right) setMissed((m) => (m.some((i) => i.id === item.id) ? m : [...m, item]));
    if (step.type === 'write') {
      if (!right) setSteps((s) => [...s, { type: 'write', item, retry: true }]);
      if (!step.retry) void saveProgress(nextProgress(progress.get(item.id), item.id, right && firstTry === null)); // trouvé au 2e essai : à revoir bientôt
    }
  };

  const next = () => {
    if (index + 1 >= steps.length && run.set) void saveResult(run.set.id, score, total);
    setIndex((i) => i + 1);
    setGiven('');
    setFirstTry(null);
    setVerdict(null);
  };

  const header = (
    <>
      <header className="account">
        <button className="ghost" onClick={onQuit}>{t('← Les séries')}</button>
      </header>
      <h1>{run.set ? t(run.set.title) : t('Révision')}</h1>
    </>
  );

  if (!step) {
    return (
      <main className="setup vocabulary">
        {header}
        <section className="card vocab-step">
          <h2>{score} / {total}</h2>
          {missed.length === 0 ? (
            <p>{t('Sans faute ! Ces mots reviendront en révision dans quelques jours.')}</p>
          ) : (
            <>
              <p>{t('Ces mots reviendront en révision très bientôt :')}</p>
              <ul>{missed.map((i) => <li key={i.id}><b>{i.term}</b> — {native === 'fr' ? i.translation_fr : i.definition}</li>)}</ul>
            </>
          )}
          <p>{t('Maintenant, sers-t’en à l’oral : {prof} connaît ces mots et te donnera l’occasion de les placer.', { prof: teacherName })}</p>
          <button className="start" disabled={!canTalk} onClick={onTalk}><Icon name="chat" />{t('Les utiliser avec {prof}', { prof: teacherName })}</button>
          <button className="secondary" onClick={onQuit}>{t('Revenir aux séries')}</button>
        </section>
      </main>
    );
  }

  const { item } = step;
  const [before, after] = item.sentence.split('___');
  // Débutant francophone : le choix du sens se fait en français.
  const inFrench = native === 'fr' && run.set?.level.startsWith('A');
  const meaning = (
    <>
      {native === 'fr' && <p className="vocab-fr">{item.translation_fr}</p>}
      <p lang={voice.lang}>{item.definition}</p>
    </>
  );
  const full = `${before}${item.answer}${after}`;

  return (
    <main className="setup vocabulary">
      {header}
      <div className="usage-bar" role="progressbar" aria-label={t('Progression')} aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={index}>
        <div style={{ width: `${(index / steps.length) * 100}%` }} />
      </div>
      <section className="card vocab-step">
        <p className="ex-meta">
          {step.type === 'write' && step.retry ? t('Encore une fois') : t(STEP_LABELS[step.type])} · {index + 1} / {steps.length}
        </p>

        {step.type === 'card' && (
          <>
            <h2 lang={voice.lang}>{item.term} <Listen key={item.id} voice={voice} text={item.term} /></h2>
            {meaning}
            <p className="vocab-example" lang={voice.lang}>
              {before}<b>{item.answer}</b>{after} <Listen key={`${item.id}-ex`} voice={voice} text={full} />
            </p>
            {item.note && native === 'fr' && <p className="ex-rule">{item.note}</p>}
            <button key={index} className="start" autoFocus onClick={next}>
              {steps[index + 1]?.type === 'card' ? t('Suivant') : t('Je commence les exercices')}
            </button>
            {steps[index + 1]?.type === 'card' && (
              <button className="ghost vocab-skip" onClick={() => setIndex(steps.findIndex((s) => s.type !== 'card'))}>{t('Je les connais déjà : passer aux exercices')}</button>
            )}
          </>
        )}

        {step.type === 'choice' && (
          <>
            <h2 lang={voice.lang}>{item.term}</h2>
            <p>{t('Quel est le sens ?')}</p>
            <div className="vocab-options">
              {step.options.map((o) => (
                <button key={o} lang={inFrench ? 'fr' : voice.lang} disabled={verdict !== null || o === firstTry} onClick={() => answer(o)}
                  className={verdict !== null && o === item.definition ? 'vocab-option right' : o === firstTry || (verdict !== null && o === given) ? 'vocab-option wrong' : 'vocab-option'}>
                  {inFrench ? run.items.find((i) => i.definition === o)?.translation_fr : o}
                </button>
              ))}
            </div>
          </>
        )}

        {step.type === 'write' && (
          <>
            {meaning}
            <p className="ex-prompt" lang={voice.lang}>{before}<span className="vocab-gap">{verdict === null ? hint(item.answer) : item.answer}</span>{after}</p>
            <form onSubmit={(e) => { e.preventDefault(); if (dictating) return; if (verdict === null) answer(given); else next(); }}>
              {verdict === null && (
                <>
                  <DictateInput key={`${index}-${firstTry === null ? 1 : 2}`} value={given} onValue={setGiven} onBusy={setDictating} sentence={item.sentence} placeholder={t('Le mot qui manque')} aria-label={t('Le mot qui manque')}
                    autoFocus lang={voice.lang} autoCapitalize="off" autoComplete="off" spellCheck={false} />
                  <button className="start" disabled={dictating || !given.trim()}>{t('Vérifier')}</button>
                </>
              )}
            </form>
          </>
        )}

        {verdict === null && firstTry !== null && (
          <div className="verdict retry" role="status">
            <b>{t('Pas encore. Il te reste un essai.')}</b>
            {step.type === 'write' && <p>{t('Ta réponse : « {mot} ».', { mot: firstTry })}</p>}
          </div>
        )}

        {verdict !== null && (
          <>
            <div className={verdict ? 'verdict ok' : 'verdict ko'} role="status">
              <b>{verdict ? (firstTry === null ? t('Bravo !') : t('Bravo, trouvé au 2e essai !')) : step.type === 'write' ? t('Réponse : {mot}', { mot: item.answer }) : t('Pas tout à fait.')}</b>
              {!verdict && step.type === 'write' && <p>{t('Ta réponse : « {mot} ».', { mot: given })}</p>}
              <p><b lang={voice.lang}>{item.term}</b>{native === 'fr' ? ` : ${item.translation_fr}` : ''} <Listen key={`${index}-full`} voice={voice} text={full} /></p>
            </div>
            <button key={`next-${index}`} className="start" autoFocus onClick={next}>{index + 1 < steps.length ? t('Suivant') : t('Voir mon score')}</button>
          </>
        )}
      </section>
    </main>
  );
}

/** Petit bouton qui fait dire le texte par la voix du prof. */
function Listen({ voice, text }: { voice: VoiceParams; text: string }) {
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const play = async () => {
    setState('loading');
    try {
      await playText(voice, text);
      setState('idle');
    } catch {
      setState('error');
    }
  };
  return (
    <button type="button" className="listen" disabled={state === 'loading'} onClick={() => void play()}
      aria-label={t('Écouter : {mot}', { mot: text })} title={state === 'error' ? t('La voix est indisponible pour le moment') : t('Écouter')}>
      {state === 'loading' ? '…' : <Icon name={state === 'error' ? 'mute' : 'sound'} />}
    </button>
  );
}
