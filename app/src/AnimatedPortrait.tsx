// La vignette du prof, animée pendant le cours : la bouche suit sa voix, les yeux clignent,
// la tête bouge un peu. Tout est calculé sur l'appareil : aucun coût à la minute.
import { useEffect, useRef } from 'react';
import { TeacherPortrait } from './TeacherPortrait';

type Props = { teacher: string; name: string; state: string; track: MediaStreamTrack | undefined };

export function AnimatedPortrait({ teacher, name, state, track }: Props) {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!track || !root.current) return;
    const smile = root.current.querySelector<SVGElement>('.mouth-closed');
    const open = root.current.querySelector<SVGElement>('.mouth-open');
    const lips = root.current.querySelector<SVGPathElement>('.mouth-lips');
    const teeth = root.current.querySelector<SVGElement>('.mouth-teeth');
    if (!smile || !open || !lips || !teeth) return;

    const audio = new AudioContext();
    void audio.resume().catch(() => undefined);
    const source = audio.createMediaStreamSource(new MediaStream([track]));
    const analyser = audio.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.5;
    source.connect(analyser); // analyse seulement : le son sort déjà par la salle
    const bins = new Uint8Array(analyser.frequencyBinCount);
    const hz = audio.sampleRate / analyser.fftSize;
    const band = (from: number, to: number) => {
      let sum = 0;
      const a = Math.floor(from / hz);
      const b = Math.max(a + 1, Math.floor(to / hz));
      for (let i = a; i < b; i++) sum += bins[i];
      return sum / (b - a) / 255;
    };

    let frame = 0;
    let height = 0;
    let width = 7;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      analyser.getByteFrequencyData(bins);
      const low = band(150, 900); // voyelles
      const mid = band(1000, 2800); // a, é, i : bouche étirée
      const high = band(3500, 7500); // s, ch, f : presque fermée, dents visibles
      const voiced = Math.max(0, low - 0.18);
      const hiss = high > low * 0.9 && high > 0.15;
      const targetH = hiss ? 1.6 : Math.min(7.5, voiced * 13);
      const targetW = hiss ? 7.5 : mid < low * 0.45 ? 4.6 : 5.6 + Math.min(2.2, mid * 4); // o, ou : bouche ronde
      height += (targetH - height) * 0.45;
      width += (targetW - width) * 0.3;
      const speaking = height > 0.5;
      smile.style.display = speaking ? 'none' : '';
      open.style.display = speaking ? '' : 'none';
      if (!speaking) return;
      // Bouche centrée en (151, 180) dans le dessin du prof, 2,4 fois plus grand que ces mesures.
      const [x, y, w, h] = [151, 180, width * 2.4, height * 2.4];
      lips.setAttribute('d', `M${x - w} ${y} Q${x} ${y - h * 0.7} ${x + w} ${y} Q${x} ${y + h * 1.7} ${x - w} ${y} Z`);
      teeth.setAttribute('width', String(w));
      teeth.setAttribute('x', String(x - w / 2));
      teeth.setAttribute('y', String(y - h * 0.3));
      teeth.setAttribute('height', String(Math.min(4, h * 0.35)));
    };
    draw();
    return () => {
      cancelAnimationFrame(frame);
      source.disconnect();
      void audio.close();
      smile.style.display = '';
      open.style.display = 'none';
    };
  }, [track, teacher]);

  return (
    <div ref={root} className={`animated-portrait is-${state}`} role="img" aria-label={name}>
      <TeacherPortrait id={teacher} shape="bust" live />
    </div>
  );
}
