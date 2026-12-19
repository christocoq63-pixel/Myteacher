// Profil du prof : la langue qu'il enseigne à l'élève, son accent, sa voix et son apparence.
import { useState } from 'react';
import { accentsFor, teacherById } from './catalog';
import { Chips } from './Chips';
import { type Choice, OPTIONS } from './choices';
import { playText } from './readAloud';
import { TeacherPortrait } from './TeacherPortrait';

const HELLO: Record<string, (name: string) => string> = {
  en: (n) => `Hello! I'm ${n}. I'm looking forward to our lessons together.`,
  es: (n) => `¡Hola! Soy ${n}. Tengo muchas ganas de empezar nuestras clases.`,
  de: (n) => `Hallo! Ich bin ${n}. Ich freue mich auf unseren Unterricht.`,
  it: (n) => `Ciao! Sono ${n}. Non vedo l'ora di iniziare le nostre lezioni.`,
  pt: (n) => `Olá! Sou ${n}. Estou feliz por começar as nossas aulas.`,
  fr: (n) => `Bonjour ! Je suis ${n}. J’ai hâte de commencer nos cours.`,
  ar: (n) => `مرحباً! أنا ${n}. يسعدني أن نبدأ دروسنا معاً.`,
  mfe: (n) => `Bonzour! Mo apel ${n}. Mo kontan koumans nou bann lekour.`,
};

type Props = { choice: Choice; lessons: number; onChange: (changes: Partial<Choice>) => void; onDone: () => void; onSwitch: () => void };

export function TeacherProfile({ choice, lessons, onChange, onDone, onSwitch }: Props) {
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = teacherById(choice.teacher);
  const accents = accentsFor(choice.lang);

  const listen = async () => {
    setPlaying(true);
    setError(null);
    try {
      await playText({ lang: choice.lang, accent: choice.accent, teacher: choice.teacher, tts: choice.tts, speed: choice.speed }, HELLO[choice.lang](t.name));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPlaying(false);
    }
  };

  return (
    <main className="setup">
      <header className="account"><button className="ghost" onClick={onDone}>← Retour</button></header>
      <section className="teacher-profile">
        <TeacherPortrait id={t.id} size={110} />
        <div>
          <h1>{t.name}</h1>
          <p className="muted">{lessons > 0 ? `${lessons} cours ensemble` : 'Ton prof particulier'}</p>
          <button className="link" onClick={onSwitch}>Changer de prof</button>
        </div>
      </section>
      <Chips label={`${t.name} t’enseigne`} options={OPTIONS.lang.options} value={choice.lang} onChange={(lang) => onChange({ lang })} />
      {accents.length > 1 && (
        <Chips label="Accent" options={accents.map((a) => ({ value: a.id, label: a.label }))} value={choice.accent} onChange={(accent) => onChange({ accent })} />
      )}
      <Chips label="Voix" options={OPTIONS.tts.options} value={choice.tts} onChange={(tts) => onChange({ tts })} />
      {choice.tts !== 'elevenlabs' && (
        <button className="secondary listen" disabled={playing} onClick={() => void listen()}>{playing ? 'Un instant…' : `🔊 Écouter ${t.name}`}</button>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <Chips label="Apparence pendant le cours" options={OPTIONS.avatar.options} value={choice.avatar} onChange={(avatar) => onChange({ avatar })} />
      <button className="start" onClick={onDone}>C’est bon</button>
    </main>
  );
}
