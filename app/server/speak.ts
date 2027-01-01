// Lecture à voix haute d'un texte de « Lecture » par la voix du prof choisi.
//
//   POST /api/reader/speak  { lang, accent, teacher, tts, speed, text } → audio MP3
//
// Même voix que pendant le cours : Deepgram Aura-2 si le prof en a une pour cet
// accent (et que l'élève a choisi Deepgram), sinon Azure. Le texte est envoyé
// paragraphe par paragraphe par l'appli. Les clés restent sur le serveur.

import catalog from '../../shared/teachers.json' with { type: 'json' };
import extra from '../../shared/translator.json' with { type: 'json' };
import { type AccessEnv, fetchUsage, verifyUser } from './access.ts';
import { overLimit } from './limits.ts';

type Voice = { aura?: string; azure: string };
type Accent = { id: string; voices: Record<string, Voice[]> };
const ACCENTS = catalog.accents as Record<string, Accent[]>;
const TEACHERS = catalog.teachers as { id: string; gender: string; slot: number }[];
const SPEEDS = ['0.8', '0.9', '1', '1.1', '1.2', '1.3', '1.4', '1.5'];
const MAX_CHARS = 1800; // un paragraphe (Deepgram accepte 2 000 caractères)

export type SpeakResult = { status: number; audio?: Buffer; error?: string };
export type SpeakKeys = { deepgram?: string; azureKey?: string; azureRegion?: string };

function pickVoice(lang: string, accent: unknown, teacher: unknown): Voice | null {
  const accents = ACCENTS[lang];
  if (!accents?.length) {
    // Langue du traducteur que les profs n'enseignent pas : une voix du même genre que le prof.
    const l = extra.languages.find((x) => x.id === lang);
    return l ? { azure: TEACHERS.find((x) => x.id === teacher)?.gender === 'male' ? l.male : l.female } : null;
  }
  const a = accents.find((x) => x.id === accent) ?? accents[0];
  const t = TEACHERS.find((x) => x.id === teacher) ?? TEACHERS[0];
  const list = a.voices[t.gender] ?? [];
  return list.length ? list[t.slot % list.length] : null;
}

function escapeXml(s: string) {
  return s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!);
}

async function deepgram(key: string, model: string, text: string, speed: string): Promise<Buffer | null> {
  const url = new URL('https://api.deepgram.com/v1/speak');
  url.searchParams.set('model', model);
  url.searchParams.set('encoding', 'mp3');
  url.searchParams.set('mip_opt_out', 'true'); // comme pendant les cours
  if (speed !== '1') url.searchParams.set('speed', speed);
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Token ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) {
    console.error('deepgram speak', res.status, (await res.text()).slice(0, 200));
    return null;
  }
  return Buffer.from(await res.arrayBuffer());
}

async function azure(key: string, region: string, voice: string, text: string, speed: string): Promise<Buffer | null> {
  const locale = voice.split('-').slice(0, 2).join('-');
  const ssml =
    `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${locale}">` +
    `<voice name="${escapeXml(voice)}"><prosody rate="${speed}">${escapeXml(text)}</prosody></voice></speak>`;
  const res = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': key,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
      'User-Agent': 'MyTeacher',
    },
    body: ssml,
  });
  if (!res.ok) {
    console.error('azure speak', res.status, (await res.text()).slice(0, 200));
    return null;
  }
  return Buffer.from(await res.arrayBuffer());
}

export async function speak(cfg: AccessEnv, keys: SpeakKeys, authHeader: string | undefined, body: Record<string, unknown>): Promise<SpeakResult> {
  const lang = typeof body.lang === 'string' ? body.lang : '';
  const text = typeof body.text === 'string' ? body.text.trim().slice(0, MAX_CHARS) : '';
  const speed = typeof body.speed === 'string' && SPEEDS.includes(body.speed) ? body.speed : '1';
  const voice = pickVoice(lang, body.accent, body.teacher);
  if (!voice || !text) return { status: 400, error: 'Requête invalide' };

  const userId = await verifyUser(cfg, authHeader);
  if (!userId) return { status: 401, error: 'Connecte-toi pour écouter les textes.' };
  const usage = await fetchUsage(cfg, userId);
  if (!usage || usage.status !== 'active') return { status: 402, error: 'Ton essai ou ton abonnement est terminé.' };
  const over = overLimit(userId, { speak_chars: text.length });
  if (over) return { status: 429, error: over };

  let audio: Buffer | null = null;
  if (body.tts === 'deepgram' && voice.aura && keys.deepgram) audio = await deepgram(keys.deepgram, voice.aura, text, speed);
  if (!audio && keys.azureKey && keys.azureRegion) audio = await azure(keys.azureKey, keys.azureRegion, voice.azure, text, speed);
  if (!audio && voice.aura && keys.deepgram) audio = await deepgram(keys.deepgram, voice.aura, text, speed);
  return audio ? { status: 200, audio } : { status: 502, error: 'La voix du prof est indisponible pour le moment.' };
}
