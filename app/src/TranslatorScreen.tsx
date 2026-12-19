// Traducteur (repris de MonProf) : on parle ou on écrit, dans un sens ou dans l'autre,
// et la traduction est lue à voix haute. Pratique en voyage ou face à un natif.
import { Icon } from './Icon';
import { useEffect, useRef, useState } from 'react';
import { authHeaders } from './auth';
import { validAccent } from './catalog';
import { playText, type VoiceParams } from './readAloud';

const MAX_SECONDS = 60;
const NATIVE_LABELS: Record<string, string> = { fr: 'Français', en: 'Anglais', es: 'Espagnol', pt: 'Portugais', de: 'Allemand' };

type Props = { langLabel: string; native: string; voice: VoiceParams; onBack: () => void };

/** Pourquoi le micro ne s'ouvre pas, en clair. */
function micProblem(e: unknown): string {
  const name = (e as { name?: string } | null)?.name;
  if (!navigator.mediaDevices) return 'Ce navigateur ne donne pas accès au micro. Ouvre MyTeacher dans Chrome, Edge ou Safari.';
  if (name === 'NotAllowedError') return 'Le micro est bloqué. Touche l’icône à gauche de l’adresse du site, autorise le micro, puis recommence.';
  if (name === 'NotFoundError') return 'Aucun micro trouvé. Branche un micro ou un casque, puis recommence.';
  if (name === 'NotReadableError') return 'Le micro est déjà utilisé par une autre application. Ferme-la, puis recommence.';
  return 'Le micro n’est pas disponible. Tu peux écrire ton texte.';
}

async function read(res: Response): Promise<string> {
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data.text as string;
}

export function TranslatorScreen({ langLabel, native, voice, onBack }: Props) {
  const [toTarget, setToTarget] = useState(true); // vrai : de ma langue vers celle que j'apprends
  const [text, setText] = useState('');
  const [result, setResult] = useState<{ source: string; text: string } | null>(null);
  const [state, setState] = useState<'idle' | 'recording' | 'working'>('idle');
  const [error, setError] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const cancelled = useRef(false);

  const nativeLabel = NATIVE_LABELS[native] ?? native;
  const way = (target: boolean): { from: string; to: string; spoken: VoiceParams } => ({
    from: target ? native : voice.lang,
    to: target ? voice.lang : native,
    spoken: target ? voice : { ...voice, lang: native, accent: validAccent(native, '') },
  });
  const { from, to } = way(toTarget);

  // Départ de l'écran : le micro est coupé et le son en cours n'est pas envoyé.
  useEffect(() => {
    cancelled.current = false;
    return () => {
      cancelled.current = true;
      if (recorder.current?.state === 'recording') recorder.current.stop();
    };
  }, []);

  const say = (value: string, target = toTarget) => playText(way(target).spoken, value).catch(() => setError('La voix est indisponible pour le moment, mais la traduction est affichée.'));

  const translate = async (source: string, target = toTarget) => {
    const dir = way(target);
    setState('working');
    setError(null);
    setResult(null);
    try {
      const out = await read(
        await fetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
          body: JSON.stringify({ from: dir.from, to: dir.to, accent: dir.spoken.accent, text: source }),
        }),
      );
      if (cancelled.current) return;
      setResult({ source, text: out });
      void say(out, target);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setState('idle');
    }
  };

  const sendAudio = async (blob: Blob, target: boolean) => {
    setState('working');
    try {
      const heard = await read(
        await fetch(`/api/transcribe?lang=${way(target).from}`, { method: 'POST', headers: { 'Content-Type': blob.type || 'audio/webm', ...(await authHeaders()) }, body: blob }),
      );
      if (cancelled.current) return;
      if (!heard) {
        setError('Je n’ai rien entendu. Parle plus près du micro, puis touche le bouton pour arrêter.');
        setState('idle');
        return;
      }
      setText(heard);
      await translate(heard, target);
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

  const toggleMic = async (target: boolean) => {
    if (state === 'recording') {
      recorder.current?.stop();
      return;
    }
    choose(target);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      setError(micProblem(e));
      return;
    }
    const release = () => stream.getTracks().forEach((t) => t.stop());
    if (cancelled.current) return release();
    const rec = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    const timer = window.setTimeout(() => rec.state === 'recording' && rec.stop(), MAX_SECONDS * 1000);
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      window.clearTimeout(timer);
      release();
      if (!cancelled.current) void sendAudio(new Blob(chunks, { type: rec.mimeType }), target);
    };
    recorder.current = rec;
    rec.start();
    setState('recording');
  };

  return (
    <main className="setup translator">
      <header className="account">
        <button className="ghost" onClick={onBack}>← Retour</button>
      </header>
      <h1>Traducteur</h1>
      <p className="lead">Touche le micro de la langue que tu vas parler. Touche-le encore quand tu as fini.</p>
      <div className="talk-mics">
        {[true, false].map((target) => {
          const on = state === 'recording' && toTarget === target;
          const label = target ? nativeLabel : langLabel;
          return (
            <button key={String(target)} type="button" className={on ? 'talk-mic on' : 'talk-mic'} disabled={state === 'working' || (state === 'recording' && !on)}
              aria-label={on ? 'Arrêter et traduire' : `Parler en ${label.toLowerCase()}`} onClick={() => void toggleMic(target)}>
              <span className="talk-round"><Icon name={on ? 'stop' : 'mic'} size={34} width={2} /></span>
              <b>{label}</b>
              <small>{on ? 'J’écoute…' : state === 'working' && toTarget === target ? 'Traduction…' : 'Parler'}</small>
            </button>
          );
        })}
      </div>

      {error && <p className="card warn">{error}</p>}
      {result && (
        <section className="card translation" role="status">
          <p className="ex-meta" dir="auto">{result.source}</p>
          <p className="ex-prompt" dir="auto" lang={to}>{result.text}</p>
          <button className="secondary" onClick={() => void say(result.text)}><Icon name="sound" />Réécouter</button>
        </section>
      )}

      <h2 className="talk-title">Ou écris ton texte</h2>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={toTarget} disabled={state !== 'idle'} className={toTarget ? 'tab on' : 'tab'} onClick={() => choose(true)}>{nativeLabel} → {langLabel}</button>
        <button role="tab" aria-selected={!toTarget} disabled={state !== 'idle'} className={toTarget ? 'tab' : 'tab on'} onClick={() => choose(false)}>{langLabel} → {nativeLabel}</button>
      </div>
      <form className="translator-form" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void translate(text.trim()); }}>
        <textarea value={text} maxLength={1500} rows={3} dir="auto" lang={from} disabled={state !== 'idle'} onChange={(e) => setText(e.target.value)}
          aria-label="Texte à traduire" placeholder={`Écris en ${(toTarget ? nativeLabel : langLabel).toLowerCase()}`} />
        <button className="secondary" disabled={state !== 'idle' || !text.trim()}>Traduire</button>
      </form>
    </main>
  );
}
