import { speedLabel } from './choices';
import { rich } from './i18n';

/** Vitesse de la voix du prof : curseur de ×0,8 à ×1,5. */
export function SpeedSlider({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label className="speed-slider">
      <span>{rich('Vitesse de la voix : **{v}**', { v: speedLabel(value) })}</span>
      <input type="range" min={0.8} max={1.5} step={0.1} value={value} aria-valuetext={speedLabel(value)}
        // 1.1 + 0.1 = 1.2000000000000002 : on arrondit pour retrouver une valeur connue du serveur.
        onChange={(e) => onChange(String(Math.round(Number(e.target.value) * 10) / 10))} />
    </label>
  );
}
