// Options proposées à l'écran de réglage du prototype.
// Les valeurs doivent correspondre à server/token.ts et agent/config.py.
import { locale, low, t } from './i18n';

export type Choice = {
  lang: string;
  level: string;
  native: string;
  tts: string;
  avatar: string;
  teacher: string; // id dans shared/teachers.json
  accent: string; // id d'accent pour la langue choisie
  speed: string; // vitesse de la voix du prof ('1' = normale)
};

export type Option = { value: string; label: string; hint?: string };

/** Vitesses acceptées par le serveur : de 0.8 à 1.5, par pas de 0.1. */
export function speedLabel(v: string): string {
  return v === '1' ? t('normale') : `×${Number(v).toLocaleString(locale())}`;
}

export const OPTIONS: Record<Exclude<keyof Choice, 'teacher' | 'accent' | 'speed'>, { label: string; options: Option[] }> = {
  lang: {
    label: 'Langue à apprendre',
    options: [
      { value: 'en', label: 'Anglais' },
      { value: 'es', label: 'Espagnol' },
      { value: 'de', label: 'Allemand' },
      { value: 'it', label: 'Italien' },
      { value: 'pt', label: 'Portugais' },
      { value: 'fr', label: 'Français' },
      { value: 'ar', label: 'Arabe' },
      { value: 'mfe', label: 'Créole mauricien', hint: 'transcription et voix françaises pour l’instant' },
    ],
  },
  level: {
    label: 'Niveau',
    options: [
      { value: 'beginner', label: 'Débutant (A1–A2)' },
      { value: 'intermediate', label: 'Intermédiaire (B1–B2)' },
      { value: 'advanced', label: 'Avancé (C1–C2)' },
    ],
  },
  native: {
    label: 'Ma langue',
    options: [
      { value: 'fr', label: 'Français' },
      { value: 'en', label: 'English' },
      { value: 'es', label: 'Español' },
      { value: 'pt', label: 'Português' },
      { value: 'de', label: 'Deutsch' },
    ],
  },
  tts: {
    label: 'Voix',
    options: [
      { value: 'azure', label: 'Azure Neural', hint: 'pour tous les accents' },
      { value: 'deepgram', label: 'Deepgram Aura-2', hint: 'la plus rapide' },
      { value: 'elevenlabs', label: 'ElevenLabs Flash', hint: 'la plus naturelle' },
    ],
  },
  avatar: {
    label: 'Avatar',
    options: [
      { value: 'portrait', label: 'Portrait animé' },
      { value: 'local', label: 'Personnage 3D' },
      { value: 'simli', label: 'Vidéo réaliste' },
    ],
  },
};

/** Options d'un réglage, dans la langue de l'interface (les langues maternelles restent écrites dans leur propre langue). */
export const optionsFor = (key: keyof typeof OPTIONS): Option[] =>
  key === 'native' ? OPTIONS.native.options : OPTIONS[key].options.map((o) => ({ ...o, label: t(o.label), hint: o.hint && t(o.hint) }));

/** Nom d'une langue enseignée, dans la langue de l'interface. */
export const langName = (id: string) => t(OPTIONS.lang.options.find((o) => o.value === id)?.label ?? id);
/** Le même, au milieu d'une phrase : « anglais », « English ». */
export const langInText = (id: string) => low(langName(id));

export const DEFAULT_CHOICE: Choice = {
  lang: 'en',
  level: 'beginner',
  native: 'fr',
  tts: 'azure',
  avatar: 'local',
  teacher: 'anna',
  accent: 'en-US',
  speed: '1.1',
};

/** Cerveaux des profs : choisis par l'administrateur seulement. */
export const BRAINS: Option[] = [
  { value: 'claude-haiku', label: 'Claude Haiku 4.5', hint: 'Anthropic' },
  { value: 'mistral-small', label: 'Mistral Small', hint: 'le moins cher' },
  { value: 'mistral-medium', label: 'Mistral Medium', hint: 'hébergé en Europe' },
];
