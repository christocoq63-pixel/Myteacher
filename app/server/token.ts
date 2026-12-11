// Création du jeton LiveKit d'une session de cours.
//
// Le jeton autorise l'élève à rejoindre une salle unique ET demande à LiveKit
// d'y envoyer l'agent « prof » avec la configuration choisie (métadonnées).
//
// Prototype : utilisé par le serveur de dev Vite (vite.config.ts).
// Production : ce code ira dans une fonction Supabase qui vérifie d'abord
// que l'élève est connecté et que son abonnement est actif.

import { AccessToken, RoomAgentDispatch, RoomConfiguration } from 'livekit-server-sdk';

export const AGENT_NAME = 'prof';

const ALLOWED = {
  lang: ['en', 'es', 'de', 'it', 'pt', 'fr', 'mfe'],
  level: ['beginner', 'intermediate', 'advanced'],
  native: ['fr', 'en', 'es', 'pt', 'de'],
  llm: ['claude-haiku', 'mistral-small', 'mistral-medium'],
  tts: ['azure', 'elevenlabs'],
  avatar: ['local', 'simli'],
} as const;

export type SessionChoice = {
  lang: string;
  level: string;
  native: string;
  llm: string;
  tts: string;
  avatar: string;
  teacher_name: string;
};

/** Ne garde que des valeurs connues : le client ne peut rien injecter d'autre. */
export function sanitizeChoice(input: unknown): SessionChoice {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const pick = <K extends keyof typeof ALLOWED>(key: K): string => {
    const value = raw[key];
    const allowed = ALLOWED[key] as readonly string[];
    return typeof value === 'string' && allowed.includes(value) ? value : allowed[0];
  };
  const name = typeof raw.teacher_name === 'string' ? raw.teacher_name.trim().slice(0, 30) : '';
  return {
    lang: pick('lang'),
    level: pick('level'),
    native: pick('native'),
    llm: pick('llm'),
    tts: pick('tts'),
    avatar: pick('avatar'),
    teacher_name: name || 'Emma',
  };
}

export async function createSessionToken(
  choice: SessionChoice,
  creds: { apiKey: string; apiSecret: string },
  identity: string,
): Promise<string> {
  const roomName = `cours-${crypto.randomUUID()}`;
  const at = new AccessToken(creds.apiKey, creds.apiSecret, { identity, ttl: '1h' });
  at.addGrant({ room: roomName, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true });
  at.roomConfig = new RoomConfiguration({
    agents: [new RoomAgentDispatch({ agentName: AGENT_NAME, metadata: JSON.stringify(choice) })],
  });
  return at.toJwt();
}
