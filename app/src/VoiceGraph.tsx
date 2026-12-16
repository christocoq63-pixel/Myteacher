// Graphique de la voix en temps réel, pour travailler la prononciation.
//
// - Fond : spectrogramme (0–4 kHz). Chaque son a sa « signature » de fréquences :
//   les voyelles forment des bandes horizontales (formants), « s » / « ch » des
//   zones claires en haut, les silences restent noirs.
// - Ligne : la mélodie de la voix (hauteur, 70–400 Hz). Elle montre l'intonation :
//   une question qui monte, une phrase affirmative qui descend.
// Le prof est affiché au-dessus de l'élève : on regarde sa forme, puis on l'imite.

import { useEffect, useRef } from 'react';

const MAX_HZ = 4000; // au-delà, peu utile pour la parole
const PITCH_MIN = 70;
const PITCH_MAX = 400;
const PX_PER_SEC = 110; // vitesse de défilement (≈ 4–5 s visibles)

let sharedCtx: AudioContext | null = null;
function audioContext(): AudioContext {
  if (!sharedCtx || sharedCtx.state === 'closed') sharedCtx = new AudioContext();
  if (sharedCtx.state === 'suspended') void sharedCtx.resume();
  return sharedCtx;
}

/** Hauteur fondamentale par autocorrélation (assez précis pour la voix parlée). */
function detectPitch(buf: Float32Array, sampleRate: number): number | null {
  let rms = 0;
  for (let i = 0; i < buf.length; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / buf.length);
  if (rms < 0.01) return null; // silence
  const minLag = Math.floor(sampleRate / PITCH_MAX);
  const maxLag = Math.min(Math.floor(sampleRate / PITCH_MIN), buf.length >> 1);
  const n = buf.length - maxLag;
  let energy = 0;
  for (let i = 0; i < n; i++) energy += buf[i] * buf[i];
  let best = -1;
  const corr = new Float32Array(maxLag + 2);
  for (let lag = minLag - 1; lag <= maxLag + 1; lag++) {
    let c = 0;
    for (let i = 0; i < n; i++) c += buf[i] * buf[i + lag];
    corr[lag] = c;
    if (lag >= minLag && lag <= maxLag && c > best) best = c;
  }
  // Premier pic local proche du maximum : évite de prendre 2 ou 3 périodes
  // (erreur d'octave qui ferait sauter la courbe vers le grave).
  let bestLag = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    if (corr[lag] >= 0.9 * best && corr[lag] >= corr[lag - 1] && corr[lag] >= corr[lag + 1]) {
      bestLag = lag;
      best = corr[lag];
      break;
    }
  }
  if (bestLag === 0 || best / energy < 0.5) return null; // pas assez périodique (consonne, bruit)
  // Interpolation parabolique autour du pic pour plus de précision.
  const a = corr[bestLag - 1] ?? best;
  const b = best;
  const c = corr[bestLag + 1] ?? best;
  const shift = (a - c) / (2 * (a - 2 * b + c) || 1);
  return sampleRate / (bestLag + (Number.isFinite(shift) ? shift : 0));
}

// Palette « magma » simplifiée : noir → violet → orange → jaune.
const PALETTE = (() => {
  const stops = [
    [0, [14, 14, 30]],
    [0.35, [90, 24, 120]],
    [0.65, [222, 84, 70]],
    [0.85, [250, 170, 60]],
    [1, [252, 245, 180]],
  ] as const;
  const out: string[] = [];
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let k = 0;
    while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
    const [t0, c0] = stops[k];
    const [t1, c1] = stops[k + 1];
    const f = (t - t0) / (t1 - t0);
    out.push(`rgb(${c0.map((v, j) => Math.round(v + (c1[j] - v) * f)).join(',')})`);
  }
  return out;
})();

type Props = { track?: MediaStreamTrack; label: string; lineColor: string; height?: number };

export function VoiceGraph({ track, label, lineColor, height = 110 }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const g = canvas.getContext('2d');
    if (!g) return;
    const dpr = window.devicePixelRatio || 1;
    const resize = () => {
      canvas.width = Math.round(canvas.clientWidth * dpr);
      canvas.height = Math.round(canvas.clientHeight * dpr);
      g.fillStyle = PALETTE[0];
      g.fillRect(0, 0, canvas.width, canvas.height);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    if (!track) return () => ro.disconnect();

    const ctx = audioContext();
    const source = ctx.createMediaStreamSource(new MediaStream([track]));
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0;
    analyser.minDecibels = -95;
    analyser.maxDecibels = -25;
    source.connect(analyser); // pas relié aux haut-parleurs : on mesure seulement
    const freq = new Uint8Array(analyser.frequencyBinCount);
    const wave = new Float32Array(analyser.fftSize);
    const binHz = ctx.sampleRate / analyser.fftSize;
    const maxBin = Math.min(freq.length, Math.ceil(MAX_HZ / binHz));
    let lastY: number | null = null;
    let lastT = performance.now();
    let carry = 0;
    let raf = 0;

    const draw = () => {
      raf = requestAnimationFrame(draw);
      const w = canvas.width;
      const h = canvas.height;
      // Défilement réglé sur le temps réel, pas sur le nombre d'images par seconde.
      const now = performance.now();
      carry += ((now - lastT) / 1000) * PX_PER_SEC * dpr;
      lastT = now;
      const step = Math.min(Math.floor(carry), 40 * dpr);
      if (step < 1) return;
      carry -= step;
      // Décale l'image vers la gauche, puis dessine la nouvelle colonne à droite.
      g.drawImage(canvas, step, 0, w - step, h, 0, 0, w - step, h);
      analyser.getByteFrequencyData(freq);
      const rowH = h / maxBin;
      for (let b = 0; b < maxBin; b++) {
        g.fillStyle = PALETTE[freq[b]];
        g.fillRect(w - step, h - (b + 1) * rowH, step, rowH + 1);
      }
      analyser.getFloatTimeDomainData(wave);
      const pitch = detectPitch(wave, ctx.sampleRate);
      if (pitch) {
        // Échelle logarithmique : une même montée d'intonation a la même pente, voix grave ou aiguë.
        const t = Math.log(pitch / PITCH_MIN) / Math.log(PITCH_MAX / PITCH_MIN);
        const y = h - Math.max(0, Math.min(1, t)) * h;
        g.strokeStyle = lineColor;
        g.lineWidth = 3 * dpr;
        g.lineCap = 'round';
        // On ne relie pas deux points trop éloignés (début de mot, mesure ratée).
        if (lastY !== null && Math.abs(y - lastY) > h * 0.2) lastY = null;
        g.beginPath();
        g.moveTo(lastY === null ? w - step : w - 2 * step, lastY ?? y);
        g.lineTo(w - step / 2, y);
        g.stroke();
        lastY = y;
      } else {
        lastY = null;
      }
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      source.disconnect();
    };
  }, [track, lineColor]);

  return (
    <figure className="voice-graph">
      <figcaption>
        <span className="voice-dot" style={{ background: lineColor }} /> {label}
        {!track && <small> — en attente du son…</small>}
      </figcaption>
      <canvas ref={canvasRef} style={{ height }} aria-label={`Graphique de la voix : ${label}`} />
    </figure>
  );
}
