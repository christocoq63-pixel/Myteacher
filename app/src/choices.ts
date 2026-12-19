// Options proposées à l'écran de réglage du prototype.
// Les valeurs doivent correspondre à server/token.ts et agent/config.py.

export type Choice = {
  lang: string;
  level: string;
  native: string;
  llm: string;
  tts: string;
  avatar: string;
  teacher: string; // id dans shared/teachers.json
  accent: string; // id d'accent pour la langue choisie
  speed: string; // vitesse de la voix du prof ('1' = normale)
};

type Option = { value: string; label: string; hint?: string };

export const SPEEDS = ['0.8', '0.9', '1', '1.1', '1.2', '1.3', '1.4', '1.5'];
export function speedLabel(v: string): string {
  return v === '1' ? 'Normale' : `×${v.replace('.', ',')}`;
}

export const OPTIONS: Record<Exclude<keyof Choice, 'teacher' | 'accent'>, { label: string; options: Option[] }> = {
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
  llm: {
    label: 'Cerveau du prof',
    options: [
      { value: 'claude-haiku', label: 'Claude Haiku 4.5', hint: 'Anthropic' },
      { value: 'mistral-small', label: 'Mistral Small', hint: 'le moins cher' },
      { value: 'mistral-medium', label: 'Mistral Medium', hint: 'hébergé en Europe' },
    ],
  },
  speed: {
    label: 'Vitesse de la voix du prof',
    options: SPEEDS.map((v) => ({ value: v, label: speedLabel(v) })),
  },
  tts: {
    label: 'Voix',
    options: [
      { value: 'azure', label: 'Azure Neural', hint: '≈ 15 $ / million de caractères' },
      { value: 'deepgram', label: 'Deepgram Aura-2', hint: 'la plus rapide · pas de portugais' },
      { value: 'elevenlabs', label: 'ElevenLabs Flash', hint: 'plus naturelle, plus chère' },
    ],
  },
  avatar: {
    label: 'Avatar',
    options: [
      { value: 'portrait', label: 'Vignette animée', hint: '0 € / minute' },
      { value: 'local', label: 'Personnage 3D', hint: '0 € / minute' },
      { value: 'simli', label: 'Vidéo réaliste (Simli)', hint: '≈ 0,01 $ / minute' },
    ],
  },
};

export const DEFAULT_CHOICE: Choice = {
  lang: 'en',
  level: 'beginner',
  native: 'fr',
  llm: 'claude-haiku',
  tts: 'deepgram',
  avatar: 'local',
  teacher: 'anna',
  accent: 'en-US',
  speed: '1',
};
