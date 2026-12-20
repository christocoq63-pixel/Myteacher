// Lecture à voix haute d'un texte par la voix du prof, paragraphe par paragraphe.
// Le paragraphe suivant est préparé pendant que le précédent est lu.
import { useCallback, useEffect, useRef, useState } from 'react';
import { authHeaders } from './auth';
import { t } from './i18n';

export type VoiceParams = { lang: string; accent: string; teacher: string; tts: string; speed: string };
export type ReadAloudState = { index: number; loading: boolean; paused: boolean } | null;

async function fetchAudio(params: VoiceParams, text: string): Promise<string> {
  const res = await fetch('/api/reader/speak', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify({ ...params, text }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(t(data.error || `HTTP ${res.status}`));
  }
  return URL.createObjectURL(await res.blob());
}

/** Joue un extrait ; la promesse se termine à la fin de l'extrait (ou quand onWake est appelé). */
function playClip(el: HTMLAudioElement, url: string, onWake: (resolve: () => void) => void): Promise<void> {
  return new Promise<void>((resolve) => {
    onWake(resolve);
    el.src = url;
    el.onended = () => resolve();
    el.onerror = () => resolve();
    el.play().catch(() => resolve());
  });
}

let shortClip: HTMLAudioElement | null = null;

/** Fait dire un mot ou une phrase courte (un seul son à la fois). */
export async function playText(params: VoiceParams, text: string): Promise<void> {
  const url = await fetchAudio(params, text);
  shortClip?.pause();
  const el = (shortClip = new Audio(url));
  el.onended = () => URL.revokeObjectURL(url);
  await el.play();
}

export function useReadAloud(params: VoiceParams, paragraphs: string[]) {
  const [state, setState] = useState<ReadAloudState>(null);
  const [error, setError] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const cache = useRef(new Map<number, Promise<string>>());
  const run = useRef(0); // change à chaque arrêt : les boucles en cours s'arrêtent
  const wake = useRef<(() => void) | null>(null);
  const key = JSON.stringify([params, paragraphs]);

  const clip = useCallback(
    (i: number) => {
      let p = cache.current.get(i);
      if (!p) {
        p = fetchAudio(params, paragraphs[i]);
        p.catch(() => cache.current.delete(i));
        cache.current.set(i, p);
      }
      return p;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key résume params et paragraphes
    [key],
  );

  const stop = useCallback(() => {
    run.current++;
    audio.current?.pause();
    wake.current?.();
    setState(null);
  }, []);

  const playFrom = useCallback(
    async (start: number) => {
      stop();
      setError(null);
      const id = run.current;
      const el = (audio.current ??= new Audio());
      for (let i = start; i < paragraphs.length; i++) {
        setState({ index: i, loading: true, paused: false });
        let url: string;
        try {
          url = await clip(i);
        } catch (e) {
          if (id === run.current) {
            setError((e as Error).message);
            setState(null);
          }
          return;
        }
        if (id !== run.current) return;
        if (i + 1 < paragraphs.length) void clip(i + 1).catch(() => undefined);
        setState({ index: i, loading: false, paused: false });
        await playClip(el, url, (resolve) => (wake.current = resolve));
        if (id !== run.current) return;
      }
      setState(null);
    },
    [clip, paragraphs.length, stop],
  );

  const pause = useCallback(() => {
    audio.current?.pause();
    setState((s) => (s ? { ...s, paused: true } : s));
  }, []);
  const resume = useCallback(() => {
    void audio.current?.play();
    setState((s) => (s ? { ...s, paused: false } : s));
  }, []);

  // Nouveau texte, autre voix ou départ de l'écran : on arrête et on libère l'audio préparé.
  useEffect(() => {
    const clips = cache.current;
    return () => {
      stop();
      for (const p of clips.values()) void p.then((u) => URL.revokeObjectURL(u), () => undefined);
      clips.clear();
    };
  }, [key, stop]);

  return { state, error, playFrom, pause, resume, stop };
}
