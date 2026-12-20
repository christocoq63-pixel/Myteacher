import { useEffect, useState } from 'react';

// Avatar dessiné sur l'appareil : coût nul, aucune latence ajoutée.
// La bouche suit le volume de la voix du prof (`volume` entre 0 et 1).
// Prototype volontairement simple : la version finale passera en 3D avec
// des visèmes (formes de bouche par son), sur le même principe.

type Props = {
  volume: number;
  state: string; // listening | thinking | speaking | ...
  name: string;
};

export function TeacherFace({ volume, state, name }: Props) {
  const [blink, setBlink] = useState(false);

  useEffect(() => {
    let timer: number;
    const schedule = () => {
      timer = window.setTimeout(() => {
        setBlink(true);
        window.setTimeout(() => setBlink(false), 140);
        schedule();
      }, 2500 + Math.random() * 3000);
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, []);

  const open = state === 'speaking' ? Math.min(1, volume * 2.2) : 0;
  const mouthH = 3 + open * 22;
  const thinking = state === 'thinking';
  const eyeRy = blink ? 0.8 : 7;
  const look = thinking ? -3 : 0;

  return (
    <svg className={`face face--${state}`} viewBox="0 0 200 220" role="img" aria-label={`${name}, ${state}`}>
      <defs>
        <radialGradient id="skin" cx="50%" cy="40%" r="60%">
          <stop offset="0%" stopColor="#f6d2b8" />
          <stop offset="100%" stopColor="#e2ad8c" />
        </radialGradient>
      </defs>
      {/* cheveux arrière */}
      <path d="M38 110 C30 40 170 40 162 110 L168 190 C140 205 60 205 32 190 Z" fill="#3b2a24" />
      {/* cou + épaules */}
      <rect x="84" y="160" width="32" height="30" fill="#e2ad8c" />
      <path d="M30 220 C40 180 160 180 170 220 Z" fill="#1e3a5f" />
      {/* visage */}
      <ellipse cx="100" cy="112" rx="56" ry="66" fill="url(#skin)" />
      {/* frange */}
      <path d="M44 96 C52 50 150 46 158 96 C140 74 110 70 86 78 C70 84 54 90 44 96 Z" fill="#3b2a24" />
      {/* sourcils */}
      <path d={`M68 ${thinking ? 88 : 92} q12 -6 24 0`} stroke="#3b2a24" strokeWidth="4" fill="none" strokeLinecap="round" />
      <path d={`M108 ${thinking ? 88 : 92} q12 -6 24 0`} stroke="#3b2a24" strokeWidth="4" fill="none" strokeLinecap="round" />
      {/* yeux */}
      <ellipse cx={80 + look} cy="108" rx="6" ry={eyeRy} fill="#2b1d18" />
      <ellipse cx={120 + look} cy="108" rx="6" ry={eyeRy} fill="#2b1d18" />
      {/* joues */}
      <ellipse cx="70" cy="132" rx="9" ry="5" fill="#f08a7a" opacity="0.35" />
      <ellipse cx="130" cy="132" rx="9" ry="5" fill="#f08a7a" opacity="0.35" />
      {/* nez */}
      <path d="M100 112 q-5 14 2 16" stroke="#c98d6e" strokeWidth="3" fill="none" strokeLinecap="round" />
      {/* bouche */}
      {open > 0.02 ? (
        <ellipse cx="100" cy="146" rx={12 + open * 4} ry={mouthH / 2} fill="#7a2e2e" />
      ) : (
        <path d="M86 144 q14 10 28 0" stroke="#7a2e2e" strokeWidth="4" fill="none" strokeLinecap="round" />
      )}
    </svg>
  );
}
