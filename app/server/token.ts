// Création du jeton LiveKit d'une session de cours.
//
// Le jeton autorise l'élève à rejoindre une salle unique ET demande à LiveKit
// d'y envoyer l'agent « prof » avec la configuration choisie (métadonnées).
//
// Prototype : utilisé par le serveur de dev Vite (vite.config.ts).
// Production : ce code ira dans une fonction Supabase qui vérifie d'abord
// que l'élève est connecté et que son abonnement est actif.

import { AccessToken, RoomAgentDispatch, RoomConfiguration } from 'livekit-server-sdk';
import catalog from '../../shared/teachers.json' with { type: 'json' };
import scenarioCatalog from '../../shared/scenarios.json' with { type: 'json' };

/** Cerveaux possibles ; le premier sert par défaut. Choisi par l'administrateur, jamais par l'élève. */
export const BRAINS = ['claude-haiku', 'mistral-small', 'mistral-medium'];

export const AGENT_NAME = 'prof';

const ALLOWED = {
  lang: ['en', 'es', 'de', 'it', 'pt', 'fr', 'ar', 'mfe'],
  level: ['beginner', 'intermediate', 'advanced'],
  native: ['fr', 'en', 'es', 'pt', 'de'],
  tts: ['azure', 'elevenlabs', 'deepgram'],
  avatar: ['local', 'portrait', 'simli'],
  speed: ['1', '0.8', '0.9', '1.1', '1.2', '1.3', '1.4', '1.5'],
} as const;

export type SessionChoice = {
  lang: string;
  level: string;
  native: string;
  tts: string;
  avatar: string;
  teacher: string;
  accent: string;
  speed: string;
  scenario: string; // '' = conversation libre
  interview: boolean; // entretien de niveau (7 min)
  reading: Reading | null; // texte lu dans « Lecture », dont l'élève veut discuter
};

export type Reading = { title: string; text: string };

/** Le texte n'est qu'un support de discussion : taille bornée, caractères de contrôle retirés. */
function sanitizeReading(input: unknown): Reading | null {
  if (!input || typeof input !== 'object') return null;
  const r = input as Record<string, unknown>;
  const clean = (v: unknown, max: number) =>
    // eslint-disable-next-line no-control-regex -- on retire justement les caractères de contrôle
    typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim().slice(0, max) : '';
  const title = clean(r.title, 150);
  const text = clean(r.text, 2400);
  return title && text ? { title, text } : null;
}

const TEACHER_IDS = catalog.teachers.map((t) => t.id);
const SCENARIO_IDS = scenarioCatalog.scenarios.map((s) => s.id);
const ACCENT_IDS = catalog.accents as Record<string, { id: string }[]>;

/** Ne garde que des valeurs connues : le client ne peut rien injecter d'autre. */
export function sanitizeChoice(input: unknown): SessionChoice {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const pick = <K extends keyof typeof ALLOWED>(key: K): string => {
    const value = raw[key];
    const allowed = ALLOWED[key] as readonly string[];
    return typeof value === 'string' && allowed.includes(value) ? value : allowed[0];
  };
  const lang = pick('lang');
  const accents = (ACCENT_IDS[lang] ?? []).map((a) => a.id);
  return {
    lang,
    level: pick('level'),
    native: pick('native'),
    tts: pick('tts'),
    avatar: pick('avatar'),
    speed: pick('speed'),
    teacher: typeof raw.teacher === 'string' && TEACHER_IDS.includes(raw.teacher) ? raw.teacher : TEACHER_IDS[0],
    accent: typeof raw.accent === 'string' && accents.includes(raw.accent) ? raw.accent : (accents[0] ?? ''),
    scenario: typeof raw.scenario === 'string' && SCENARIO_IDS.includes(raw.scenario) ? raw.scenario : '',
    interview: raw.interview === true && lang !== 'mfe', // créole transcrit en français : niveau impossible à juger
    reading: sanitizeReading(raw.reading),
  };
}

/** Infos de séance ajoutées par le serveur (jamais par le client). */
export type LessonGrant = { userId: string; maxSeconds: number; llm: string; timezone: string; metrics: boolean };

export async function createSessionToken(
  choice: SessionChoice,
  creds: { apiKey: string; apiSecret: string },
  identity: string,
  grant: LessonGrant,
): Promise<string> {
  // Le prof retrouve à ce nom les autres cours ouverts par l'élève, et les ferme (agent/guard.py).
  const roomName = `cours-${grant.userId}-${crypto.randomUUID()}`;
  const at = new AccessToken(creds.apiKey, creds.apiSecret, { identity, ttl: '1h' });
  at.addGrant({ room: roomName, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true });
  at.roomConfig = new RoomConfiguration({
    agents: [new RoomAgentDispatch({
        agentName: AGENT_NAME,
        // user_id / max_seconds : posés ici côté serveur, l'agent leur fait confiance.
        metadata: JSON.stringify({ ...choice, llm: grant.llm, timezone: grant.timezone, user_id: grant.userId, max_seconds: grant.maxSeconds, metrics: grant.metrics }),
      })],
  });
  return at.toJwt();
}
