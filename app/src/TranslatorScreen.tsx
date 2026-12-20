// Traducteur (repris de MonProf) : on parle ou on écrit, dans un sens ou dans l'autre,
// et la traduction est lue à voix haute. Toutes les langues sont proposées, apprises ou non. Pratique en voyage ou face à un natif.
import { Icon } from './Icon';
import { useEffect, useRef, useState } from 'react';
import { authHeaders } from './auth';
import extra from '../../shared/translator.json' with { type: 'json' };
import { validAccent } from './catalog';
import { langName, OPTIONS } from './choices';
import { useMic } from './mic';
import { playText, type VoiceParams } from './readAloud';
import { currentUi, locale, low, rich, t } from './i18n';

const TAUGHT = OPTIONS.lang.options.map((o) => o.value);

/** Toutes les langues du traducteur, nommées et triées dans la langue de l'interface. */
function allLanguages(): { id: string; label: string }[] {
  const names = new Intl.DisplayNames([currentUi()], { type: 'language' });
  const capital = (s: string) => s[0].toUpperCase() + s.slice(1);
  return [
    ...TAUGHT.map((id) => ({ id, label: langName(id) })),
    ...extra.languages.map(({ id }) => ({ id, label: capital(names.of(id) ?? id) })),
  ].sort((a, b) => a.label.localeCompare(b.label, locale()));
}

// Langue traduite souvent mais pas apprise : on propose de l'apprendre, toutes les 5 traductions.
const SUGGEST_EVERY = 5;
const COUNT_KEY = 'translator:count';
function countUse(lang: string): number {
  let counts: Record<string, number> = {};
  try {
    counts = JSON.parse(localStorage.getItem(COUNT_KEY) ?? '{}') as Record<string, number>;
  } catch {
    // compteur illisible : on repart de zéro
  }
  counts[lang] = (Number(counts[lang]) || 0) + 1;
  localStorage.setItem(COUNT_KEY, JSON.stringify(counts));
  return counts[lang];
}

type Props = {
  native: string;
  voice: VoiceParams;
  /** Langues que l'élève apprend déjà. */
  learned: string[];
  /** Il peut encore en apprendre une autre (2 au plus). */
  canSuggest: boolean;
  /** Ouvre le choix du prof pour cette langue ; absent sans l'option « 2e prof ». */
  onLearn?: (lang: string) => void;
  onBack: () => void;
};

async function read<T extends { text: string }>(res: Response): Promise<T> {
  const data = await res.json();
  if (!res.ok) throw new Error(t(data.error || `HTTP ${res.status}`));
  return data as T;
}

export function TranslatorScreen({ native, voice, learned, canSuggest, onLearn, onBack }: Props) {
  const [mine, setMine] = useState(native);
  const [other, setOther] = useState(voice.lang !== native ? voice.lang : native === 'en' ? 'es' : 'en');
  const [suggested, setSuggested] = useState<string | null>(null); // langue qu'on propose d'apprendre
  const languages = allLanguages();
  const [toTarget, setToTarget] = useState(true); // vrai : de ma langue vers celle que j'apprends
  const [text, setText] = useState('');
  const [result, setResult] = useState<{ source: string; text: string } | null>(null);
  const [busy, setState] = useState<'idle' | 'working'>('idle');
  const mic = useMic();
  const state = mic.on ? 'recording' : busy;
  const [error, setError] = useState<string | null>(null);
  const cancelled = useRef(false);

  const labelOf = (id: string) => languages.find((l) => l.id === id)?.label ?? id;
  const nativeLabel = labelOf(mine);
  const langLabel = labelOf(other);
  const way = (target: boolean): { from: string; to: string; spoken: VoiceParams } => {
    const to = target ? other : mine;
    return { from: target ? mine : other, to, spoken: to === voice.lang ? voice : { ...voice, lang: to, accent: validAccent(to, '') } };
  };
  const { from, to } = way(toTarget);

  useEffect(() => {
    cancelled.current = false;
    return () => {
      cancelled.current = true;
    };
  }, []);

  const say = (value: string, target = toTarget) => playText(way(target).spoken, value).catch(() => setError(t('La voix est indisponible pour le moment, mais la traduction est affichée.')));

  const translate = async (source: string, target = toTarget) => {
    const dir = way(target);
    setState('working');
    setError(null);
    setResult(null);
    try {
      const { text: out } = await read(
        await fetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
          body: JSON.stringify({ from: dir.from, to: dir.to, accent: dir.spoken.accent, text: source }),
        }),
      );
      if (cancelled.current) return;
      setResult({ source, text: out });
      void say(out, target);
      const unknown = [dir.from, dir.to].find((l) => TAUGHT.includes(l) && l !== native && !learned.includes(l));
      if (unknown && countUse(unknown) % SUGGEST_EVERY === 0 && canSuggest) setSuggested(unknown);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setState('idle');
    }
  };

  const sendAudio = async (blob: Blob, target: boolean) => {
    setState('working');
    try {
      const { from: spoken, to: second } = way(target);
      const { text: heard, lang } = await read<{ text: string; lang?: string }>(
        await fetch(`/api/transcribe?lang=${spoken}&other=${second}`, { method: 'POST', headers: { 'Content-Type': blob.type || 'audio/webm', ...(await authHeaders()) }, body: blob }),
      );
      if (cancelled.current) return;
      if (!heard) {
        setError(t('Je n’ai rien entendu. Parle plus près du micro, puis recommence.'));
        setState('idle');
        return;
      }
      // Il a parlé dans l'autre langue : on traduit dans l'autre sens.
      const actual = lang === second ? !target : target;
      setToTarget(actual);
      setText(heard);
      await translate(heard, actual);
    } catch (e) {
      setError((e as Error).message);
      setState('idle');
    }
  };

  const choose = (value: boolean) => {
    setToTarget(value);
    setText('');
    setResult(null);
    setError(null);
  };

  // Choisir des deux côtés la même langue : on les échange.
  const chooseLang = (target: boolean, id: string) => {
    if (target) {
      if (id === other) setOther(mine);
      setMine(id);
    } else {
      if (id === mine) setMine(other);
      setOther(id);
    }
    choose(toTarget);
  };

  const toggleMic = async (target: boolean) => {
    if (state === 'recording') {
      mic.stop();
      return;
    }
    choose(target);
    try {
      const audio = await mic.record();
      if (audio) await sendAudio(audio, target);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <main className="setup translator">
      <header className="account">
        <button className="ghost" onClick={onBack}>{t('← Retour')}</button>
      </header>
      <h1>{t('Traducteur')}</h1>
      <p className="lead">{t('Touche un micro et parle : ton texte s’écrit et se traduit dès que tu t’arrêtes.')}</p>
      <div className="talk-langs">
        {[true, false].map((target) => (
          <select key={String(target)} aria-label={target ? t('Ma langue') : t('L’autre langue')} value={target ? mine : other} disabled={state !== 'idle'} onChange={(e) => chooseLang(target, e.target.value)}>
            {languages.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select>
        ))}
      </div>
      <div className="talk-mics">
        {[true, false].map((target) => {
          const on = state === 'recording' && toTarget === target;
          const label = target ? nativeLabel : langLabel;
          return (
            <button key={String(target)} type="button" className={on ? 'talk-mic on' : 'talk-mic'} disabled={state === 'working' || (state === 'recording' && !on)}
              aria-label={on ? t('Arrêter et traduire') : t('Parler en {langue}', { langue: low(label) })} onClick={() => void toggleMic(target)}>
              <span className="talk-round" style={on ? { boxShadow: `0 0 0 ${4 + mic.level * 18}px rgb(176 72 58 / 0.25)` } : undefined}><Icon name={on ? 'stop' : 'mic'} size={34} width={2} /></span>
              <b>{label}</b>
              <small>{on ? t('J’écoute…') : state === 'working' && toTarget === target ? t('Traduction…') : t('Parler')}</small>
            </button>
          );
        })}
      </div>

      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={toTarget} disabled={state !== 'idle'} className={toTarget ? 'tab on' : 'tab'} onClick={() => choose(true)}>{nativeLabel} → {langLabel}</button>
        <button role="tab" aria-selected={!toTarget} disabled={state !== 'idle'} className={toTarget ? 'tab' : 'tab on'} onClick={() => choose(false)}>{langLabel} → {nativeLabel}</button>
      </div>
      <form className="translator-form" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void translate(text.trim()); }}>
        <textarea value={text} maxLength={1500} rows={3} dir="auto" lang={from} readOnly={state !== 'idle'} onChange={(e) => setText(e.target.value)}
          aria-label={t('Texte à traduire')} placeholder={state === 'recording' ? t('Je t’écoute') : state === 'working' ? t('J’écris ce que tu as dit…') : t('Écris en {langue}', { langue: low(toTarget ? nativeLabel : langLabel) })} />
        <button className="secondary" disabled={state !== 'idle' || !text.trim()}>{t('Traduire')}</button>
      </form>

      {error && <p className="card warn">{error}</p>}
      {result && (
        <section className="card translation" role="status">
          <p className="ex-meta" dir="auto">{result.source}</p>
          <p className="ex-prompt" dir="auto" lang={to}>{result.text}</p>
          <button className="secondary" onClick={() => void say(result.text)}><Icon name="sound" />{t('Réécouter')}</button>
        </section>
      )}
      {suggested && <LearnIt language={labelOf(suggested)} onLearn={onLearn && (() => onLearn(suggested))} onClose={() => setSuggested(null)} />}
    </main>
  );
}

/** « Et si tu apprenais cette langue ? » : se ferme tout seul, revient toutes les 5 traductions. */
function LearnIt({ language, onLearn, onClose }: { language: string; onLearn?: () => void; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    box.current?.showModal();
    const timer = window.setTimeout(() => close.current(), 10_000);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <dialog ref={box} className="learn-it" onClose={onClose} aria-labelledby="learn-it-title">
      <h2 id="learn-it-title">{t('Et si tu apprenais cette langue ?')}</h2>
      <p>{rich('Tu traduis souvent : **{langue}**. Un prof peut te l’enseigner.', { langue: language })}</p>
      {onLearn ? <button className="start" onClick={onLearn}>{t('Choisir un prof')}</button> : <p className="muted">{t('Demande l’option « 2e prof » à l’équipe MyTeacher.')}</p>}
      <button className="secondary" onClick={onClose}>{t('Plus tard')}</button>
    </dialog>
  );
}
