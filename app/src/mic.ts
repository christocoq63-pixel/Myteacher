// Micro : enregistre une phrase et s'arrête tout seul quand l'élève a fini de parler (traducteur, dictée).
import { useEffect, useRef, useState } from 'react';
import { authHeaders } from './auth';
import { t } from './i18n';

const MAX_SECONDS = 60;
const SILENCE_MS = 1800; // silence après la parole : l'élève a fini
const NO_VOICE_MS = 8000; // personne ne parle : on arrête

/** Pourquoi le micro ne s'ouvre pas, en clair. */
function micProblem(e: unknown): string {
  const name = (e as { name?: string } | null)?.name;
  if (!navigator.mediaDevices) return t('Ce navigateur ne donne pas accès au micro. Ouvre MyTeacher dans Chrome, Edge ou Safari.');
  if (name === 'NotAllowedError') return t('Le micro est bloqué. Touche l’icône à gauche de l’adresse du site, autorise le micro, puis recommence.');
  if (name === 'NotFoundError') return t('Aucun micro trouvé. Branche un micro ou un casque, puis recommence.');
  if (name === 'NotReadableError') return t('Le micro est déjà utilisé par une autre application. Ferme-la, puis recommence.');
  return t('Le micro n’est pas disponible. Tu peux écrire ton texte.');
}

/** Suit le volume du micro : `onEnd` quand l'élève a fini de parler, ou quand rien n'est arrivé. */
function watchVoice(stream: MediaStream, onLevel: (level: number) => void, onEnd: () => void): { stop: () => void; peak: () => number } {
  const ctx = new AudioContext();
  void ctx.resume();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  ctx.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  const start = performance.now();
  let noise = 0.02; // bruit de fond, mesuré en continu
  let voiced = 0;
  let lastVoice = 0;
  let peak = ctx.state === 'running' ? 0 : 1; // pas de mesure possible : on ne conclut rien
  const timer = window.setInterval(() => {
    if (ctx.state !== 'running') return;
    if (peak === 1 && !voiced) peak = 0;
    analyser.getFloatTimeDomainData(samples);
    const volume = Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
    peak = Math.max(peak, volume);
    noise = volume < noise ? volume : Math.min(0.02, noise * 1.02 + 0.00001);
    onLevel(Math.min(1, volume * 8));
    const now = performance.now();
    if (volume > Math.max(0.008, noise * 3)) {
      voiced += 100;
      lastVoice = now;
    }
    if (voiced >= 300 ? now - lastVoice > SILENCE_MS : now - start > NO_VOICE_MS) onEnd();
  }, 100);
  return {
    stop: () => {
      window.clearInterval(timer);
      void ctx.close();
    },
    peak: () => peak,
  };
}

/** `record()` rend le son à la fin de la phrase, null si l'écran a été quitté ; l'erreur lancée est affichable. */
export function useMic() {
  const [on, setOn] = useState(false);
  const [level, setLevel] = useState(0); // volume, pour que l'élève voie que le micro capte
  const recorder = useRef<MediaRecorder | null>(null);
  const gone = useRef(false);

  // Départ de l'écran : le micro est coupé et le son en cours n'est pas envoyé.
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      if (recorder.current?.state === 'recording') recorder.current.stop();
    };
  }, []);

  const record = async (): Promise<Blob | null> => {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      throw new Error(micProblem(e), { cause: e });
    }
    const release = () => stream.getTracks().forEach((track) => track.stop());
    if (gone.current) {
      release();
      return null;
    }
    return new Promise((resolve, reject) => {
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      const finish = () => rec.state === 'recording' && rec.stop();
      const timer = window.setTimeout(finish, MAX_SECONDS * 1000);
      const voice = watchVoice(stream, setLevel, finish);
      const micName = stream.getAudioTracks()[0]?.label;
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = () => {
        window.clearTimeout(timer);
        const silent = voice.peak() < 0.001;
        voice.stop();
        release();
        if (gone.current) return resolve(null);
        setLevel(0);
        setOn(false);
        if (silent) reject(new Error(t('Aucun son ne vient du micro {nom}. Vérifie qu’il n’est pas coupé, ou choisis-en un autre dans ton navigateur.', { nom: micName ? `«\u00a0${micName}\u00a0»` : '' })));
        else resolve(new Blob(chunks, { type: rec.mimeType }));
      };
      recorder.current = rec;
      rec.start();
      setOn(true);
    });
  };

  return { on, level, record, stop: () => recorder.current?.state === 'recording' && recorder.current.stop() };
}

/** Le texte de ce que l'élève a dit, dans une seule langue. */
export async function transcribe(audio: Blob, lang: string): Promise<string> {
  const res = await fetch(`/api/transcribe?lang=${lang}`, { method: 'POST', headers: { 'Content-Type': audio.type || 'audio/webm', ...(await authHeaders()) }, body: audio });
  const data = await res.json();
  if (!res.ok) throw new Error(t(data.error || `HTTP ${res.status}`));
  if (!data.text) throw new Error(t('Je n’ai rien entendu. Parle plus près du micro, puis recommence.'));
  return data.text as string;
}
