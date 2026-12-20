// « Mélodie de ma voix » : une seule ligne simple, en direct, pour l'élève.
//
// La ligne monte quand la voix devient plus aiguë (une question), descend en fin
// de phrase. Le milieu du graphique = la hauteur habituelle de l'élève, calculée
// en continu : le graphique s'adapte à chaque voix, grave ou aiguë.

import { useEffect, useRef, useState } from 'react';
import { rich, t } from './i18n';

const WINDOW_S = 6; // secondes visibles
const RANGE_ST = 9; // demi-tons affichés au-dessus et en dessous de la voix habituelle
const PITCH_MIN = 70;
const PITCH_MAX = 450;

let sharedCtx: AudioContext | null = null;
function audioContext(): AudioContext {
  if (!sharedCtx || sharedCtx.state === 'closed') sharedCtx = new AudioContext();
  if (sharedCtx.state === 'suspended') void sharedCtx.resume();
  return sharedCtx;
}

/** Hauteur de la voix par autocorrélation ; null si silence ou son non voisé (s, f, ch…). */
function detectPitch(buf: Float32Array, sampleRate: number): number | null {
  let rms = 0;
  for (let i = 0; i < buf.length; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / buf.length);
  if (rms < 0.01) return null;
  const minLag = Math.floor(sampleRate / PITCH_MAX);
  const maxLag = Math.min(Math.floor(sampleRate / PITCH_MIN), (buf.length >> 1) - 1);
  const n = buf.length - maxLag - 1;
  let energy = 0;
  for (let i = 0; i < n; i++) energy += buf[i] * buf[i];
  const corr = new Float32Array(maxLag + 2);
  let best = -1;
  for (let lag = minLag - 1; lag <= maxLag + 1; lag++) {
    let c = 0;
    for (let i = 0; i < n; i++) c += buf[i] * buf[i + lag];
    corr[lag] = c;
    if (lag >= minLag && lag <= maxLag && c > best) best = c;
  }
  // Premier pic proche du maximum : évite les erreurs d'octave.
  for (let lag = minLag; lag <= maxLag; lag++) {
    if (corr[lag] >= 0.9 * best && corr[lag] >= corr[lag - 1] && corr[lag] >= corr[lag + 1]) {
      if (corr[lag] / energy < 0.5) return null; // pas assez régulier : bruit ou consonne
      const a = corr[lag - 1];
      const b = corr[lag];
      const c = corr[lag + 1];
      const d = a - 2 * b + c;
      return sampleRate / (lag + (d ? (a - c) / (2 * d) : 0));
    }
  }
  return null;
}

const semitones = (hz: number) => 12 * Math.log2(hz / 100);

type Point = { t: number; st: number | null };
type Trend = 'up' | 'down' | 'flat' | null;

export function VoiceGraph({ track }: { track?: MediaStreamTrack }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [trend, setTrend] = useState<Trend>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const g = canvas?.getContext('2d');
    if (!canvas || !g || !track) return;

    const ctx = audioContext();
    const source = ctx.createMediaStreamSource(new MediaStream([track]));
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    source.connect(analyser); // mesure seulement : rien n'est envoyé aux haut-parleurs
    const wave = new Float32Array(analyser.fftSize);

    const points: Point[] = [];
    const voiced: number[] = []; // dernières hauteurs, pour trouver la voix habituelle
    let smooth: number | null = null;
    let run = 0; // mesures voisées consécutives
    let raf = 0;
    let lastTrend: Trend = null;

    const draw = () => {
      raf = requestAnimationFrame(draw);
      const now = performance.now() / 1000;
      analyser.getFloatTimeDomainData(wave);
      const hz = detectPitch(wave, ctx.sampleRate);
      if (hz) {
        const st = semitones(hz);
        if (smooth === null || Math.abs(st - smooth) > 5) {
          smooth = st; // début de son ou saut : on repart de zéro
          run = 1;
        } else {
          smooth = smooth * 0.6 + st * 0.4; // lissage
          run++;
        }
        voiced.push(st);
        if (voiced.length > 400) voiced.shift();
      } else {
        smooth = null;
        run = 0;
      }
      // Les premières mesures d'un son sont peu fiables : on attend qu'il soit stable.
      points.push({ t: now, st: run >= 4 ? smooth : null });
      while (points.length && points[0].t < now - WINDOW_S) points.shift();

      // Milieu = hauteur médiane de la voix de l'élève.
      const sorted = [...voiced].sort((x, y) => x - y);
      const center = sorted.length >= 15 ? sorted[sorted.length >> 1] : semitones(150);

      const dpr = window.devicePixelRatio || 1;
      const w = Math.round(canvas.clientWidth * dpr);
      const h = Math.round(canvas.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const pad = 10 * dpr;
      const yOf = (st: number) => {
        const t = Math.max(-1, Math.min(1, (st - center) / RANGE_ST));
        return h / 2 - t * (h / 2 - pad);
      };
      const xOf = (t: number) => w - ((now - t) / WINDOW_S) * w;

      g.clearRect(0, 0, w, h);
      // Ligne du milieu = ta voix habituelle.
      g.strokeStyle = '#10131f1f';
      g.lineWidth = 1 * dpr;
      g.setLineDash([6 * dpr, 6 * dpr]);
      g.beginPath();
      g.moveTo(0, h / 2);
      g.lineTo(w, h / 2);
      g.stroke();
      g.setLineDash([]);

      // La mélodie.
      const brand = getComputedStyle(document.documentElement).getPropertyValue('--brand').trim();
      g.strokeStyle = brand;
      g.lineWidth = 5 * dpr;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.beginPath();
      let drawing = false;
      for (const p of points) {
        if (p.st === null) {
          drawing = false;
          continue;
        }
        const x = xOf(p.t);
        const y = yOf(p.st);
        if (drawing) g.lineTo(x, y);
        else g.moveTo(x, y);
        drawing = true;
      }
      g.stroke();

      // Point « maintenant ».
      const last = points[points.length - 1];
      if (last?.st != null) {
        g.fillStyle = brand;
        g.beginPath();
        g.arc(w - 4 * dpr, yOf(last.st), 7 * dpr, 0, Math.PI * 2);
        g.fill();
      }

      // Tendance de la dernière demi-seconde : la voix monte, descend ou reste plate.
      const recent = points.filter((p): p is { t: number; st: number } => p.st !== null && p.t > now - 0.5);
      let next: Trend = null;
      if (recent.length > 8) {
        const delta = recent[recent.length - 1].st - recent[0].st;
        next = delta > 1.5 ? 'up' : delta < -1.5 ? 'down' : 'flat';
      }
      if (next !== lastTrend) {
        lastTrend = next;
        setTrend(next);
      }
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      source.disconnect();
    };
  }, [track]);

  return (
    <figure className="voice-graph">
      <div className="voice-graph-box">
        <span className="voice-axis top">{t('plus aigu ↑')}</span>
        <span className="voice-axis mid">{t('ta voix normale')}</span>
        <span className="voice-axis bottom">{t('plus grave ↓')}</span>
        <canvas ref={canvasRef} aria-label={t('Mélodie de ma voix en direct')} />
        <span className="voice-trend" aria-live="polite">
          {!track
            ? t('Micro coupé')
            : trend === 'up'
              ? t('↗ ta voix monte')
              : trend === 'down'
                ? t('↘ ta voix descend')
                : trend === 'flat'
                  ? t('→ voix plate')
                  : t('Parle…')}
        </span>
      </div>
      <figcaption>
        {rich('Ta voix doit **monter** à la fin d’une question et **descendre** à la fin d’une phrase. Une ligne toute plate = voix monotone : imite la musique de la phrase du prof.')}
      </figcaption>
    </figure>
  );
}
