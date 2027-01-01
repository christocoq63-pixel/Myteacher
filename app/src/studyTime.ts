// Temps de travail hors cours (exercices, lecture, vocabulaire), montré à l'administrateur.
// On ne compte que le temps actif : page visible et un geste de l'élève il y a moins de 3 minutes.
// Les cours avec le prof sont déjà mesurés par l'agent (table lesson_sessions).
import { useEffect } from 'react';
import { supabase } from './auth';

const TICK_MS = 5_000;
const IDLE_MS = 180_000;
const MIN_SECONDS = 15;
const EVENTS = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;

export type Activity = 'exercises' | 'reading' | 'vocabulary';

export function useStudyTime(activity: Activity, lang: string): void {
  useEffect(() => {
    let seconds = 0;
    let lastTick = Date.now();
    let lastGesture = Date.now();
    const gesture = () => {
      lastGesture = Date.now();
    };
    const tick = () => {
      const now = Date.now();
      // Un grand trou (ordinateur en veille) ne compte pas comme du travail.
      const gap = Math.min(now - lastTick, TICK_MS * 2);
      lastTick = now;
      if (document.visibilityState === 'visible' && now - lastGesture < IDLE_MS) seconds += gap / 1000;
    };
    const flush = () => {
      const s = Math.min(Math.round(seconds), 14_400);
      if (s < MIN_SECONDS || !supabase) return;
      seconds = 0;
      void supabase
        .from('study_time')
        .insert({ activity, lang, seconds: s })
        .then(({ error }) => error && console.warn('Temps de travail non enregistré', error.message));
    };
    const visibility = () => {
      if (document.visibilityState === 'hidden') {
        seconds += Math.min(Date.now() - lastTick, TICK_MS) / 1000;
        flush();
      }
      lastTick = Date.now();
    };
    const timer = window.setInterval(tick, TICK_MS);
    EVENTS.forEach((e) => window.addEventListener(e, gesture, { passive: true, capture: true }));
    document.addEventListener('visibilitychange', visibility);
    return () => {
      tick();
      window.clearInterval(timer);
      EVENTS.forEach((e) => window.removeEventListener(e, gesture, { capture: true }));
      document.removeEventListener('visibilitychange', visibility);
      flush();
    };
  }, [activity, lang]);
}
