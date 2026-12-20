// Profil du prof : son accent, sa voix et son apparence. La langue se choisit une seule fois, au début (setup).
import { useState } from 'react';
import { accentsFor, teacherById } from './catalog';
import { Chips } from './Chips';
import { type Choice, langInText, langName, optionsFor } from './choices';
import { Icon } from './Icon';
import { playText } from './readAloud';
import { SpeedSlider } from './SpeedSlider';
import { TeacherPortrait } from './TeacherPortrait';
import { rich, t } from './i18n';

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

type Props = {
  choice: Choice;
  lessons: number;
  onChange: (changes: Partial<Choice>) => void;
  onDone: () => void;
  onSwitch: () => void;
  /** Nouveau cours : la langue reste à choisir, parmi celles que l'élève n'apprend pas déjà. */
  setup?: { taken: string[]; onConfirm: () => void };
};

export function TeacherProfile({ choice, lessons, onChange, onDone, onSwitch, setup }: Props) {
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const prof = teacherById(choice.teacher);
  const accents = accentsFor(choice.lang);

  const listen = async () => {
    setPlaying(true);
    setError(null);
    try {
      await playText({ lang: choice.lang, accent: choice.accent, teacher: choice.teacher, tts: choice.tts, speed: choice.speed }, HELLO[choice.lang](prof.name));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPlaying(false);
    }
  };

  return (
    <main className="setup">
      <header className="account"><button className="ghost" onClick={onDone}>{t('← Retour')}</button></header>
      <section className="teacher-profile">
        <TeacherPortrait id={prof.id} shape="bust" />
        <div>
          <h1>{prof.name}</h1>
          <p className="muted">{lessons > 0 ? t('{n} cours ensemble', { n: lessons }) : t('Ton prof particulier')}</p>
          <button className="link" onClick={onSwitch}>{t('Changer de prof')}</button>
        </div>
      </section>
      {setup ? (
        <>
          <Chips label={t('{prof} t’enseigne', { prof: prof.name })} options={optionsFor('lang').filter((o) => !setup.taken.includes(o.value) && o.value !== choice.native)} value={choice.lang} onChange={(lang) => onChange({ lang })} />
          <p className="muted">{t('Choisis bien : cette langue ne pourra plus être changée. Tu pourras toujours changer de prof.')}</p>
        </>
      ) : (
        <p className="teaches">{rich('{prof} t’enseigne : **{langue}**', { prof: prof.name, langue: langName(choice.lang) })}</p>
      )}
      {accents.length > 1 && (
        <Chips label={t('Accent')} options={accents.map((a) => ({ value: a.id, label: t(a.label) }))} value={choice.accent} onChange={(accent) => onChange({ accent })} />
      )}
      <Chips label={t('Voix')} options={optionsFor('tts')} value={choice.tts} onChange={(tts) => onChange({ tts })} />
      {choice.tts !== 'elevenlabs' && (
        <button className="secondary" disabled={playing} onClick={() => void listen()}><Icon name="sound" />{playing ? t('Un instant…') : t('Écouter {prof}', { prof: prof.name })}</button>
      )}
      <SpeedSlider value={choice.speed} onChange={(speed) => onChange({ speed })} />
      {error && <p className="form-error" role="alert">{error}</p>}
      <Chips label={t('Apparence pendant le cours')} options={optionsFor('avatar')} value={choice.avatar} onChange={(avatar) => onChange({ avatar })} />
      {setup
        ? <button className="start" onClick={setup.onConfirm}>{t('Valider : {langue} avec {prof}', { langue: langInText(choice.lang), prof: prof.name })}</button>
        : <button className="start" onClick={onDone}>{t('C’est bon')}</button>}
    </main>
  );
}
