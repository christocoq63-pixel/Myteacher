import { useId } from 'react';

// Portraits dessinés des profs (SVG, aucun fichier image à charger).
// Chaque prof a son apparence : teint, coiffure, couleur de vêtement, accessoires.

type Hair = 'long' | 'bob' | 'bun' | 'short' | 'buzz' | 'wavy';

type Look = {
  bg: string;
  skin: string;
  hair: string;
  style: Hair;
  shirt: string;
  glasses?: boolean;
  beard?: 'full' | 'stubble';
};

const LOOKS: Record<string, Look> = {
  anna: { bg: '#fde3d8', skin: '#f2c9a5', hair: '#d9a94a', style: 'long', shirt: '#e8735a' },
  claire: { bg: '#dbe8f5', skin: '#c98b62', hair: '#2b1d16', style: 'bob', shirt: '#3a6ea5', glasses: true },
  sophie: { bg: '#e0f1e6', skin: '#8d5a3b', hair: '#1a1210', style: 'bun', shirt: '#5aa27c' },
  lukas: { bg: '#e3e9f2', skin: '#f0c4a0', hair: '#a0703a', style: 'short', shirt: '#1e3a5f' },
  daniel: { bg: '#f6e1e6', skin: '#6e432a', hair: '#161010', style: 'buzz', shirt: '#c4506e', beard: 'full' },
  mateo: { bg: '#fbf0d9', skin: '#d29a6f', hair: '#3b2416', style: 'wavy', shirt: '#e8b45a', beard: 'stubble' },
};

const FALLBACK: Look = LOOKS.anna;

/** Partie des cheveux dessinée derrière le visage. */
function HairBack({ look }: { look: Look }) {
  switch (look.style) {
    case 'long':
      return <path d="M24 46 C22 22 38 14 50 14 C62 14 78 22 76 46 L80 86 L20 86 Z" fill={look.hair} />;
    case 'bob':
      return <path d="M25 48 C23 24 38 16 50 16 C62 16 77 24 75 48 L76 66 C70 70 30 70 24 66 Z" fill={look.hair} />;
    case 'bun':
      return <circle cx="50" cy="13" r="10" fill={look.hair} />;
    default:
      return null;
  }
}

/** Partie des cheveux dessinée devant le front. */
function HairFront({ look }: { look: Look }) {
  switch (look.style) {
    case 'long':
      return <path d="M30 42 C30 24 42 19 52 20 C62 21 71 28 70 42 C64 32 52 28 42 32 C37 34 33 38 30 42 Z" fill={look.hair} />;
    case 'bob':
      return <path d="M29 44 C28 25 42 19 51 20 C63 21 72 29 71 44 C66 36 60 31 50 31 C40 31 33 37 29 44 Z" fill={look.hair} />;
    case 'bun':
      return <path d="M30 42 C30 25 41 20 50 20 C59 20 70 25 70 42 C63 33 37 33 30 42 Z" fill={look.hair} />;
    case 'short':
      return <path d="M30 40 C29 23 41 17 51 18 C63 19 72 26 70 40 C66 33 60 29 52 30 C44 27 35 32 30 40 Z" fill={look.hair} />;
    case 'buzz':
      return <path d="M31 38 C31 25 41 20 50 20 C59 20 69 25 69 38 C62 31 38 31 31 38 Z" fill={look.hair} />;
    case 'wavy':
      return (
        <path
          d="M29 42 C27 24 40 16 51 17 C64 18 74 26 71 42 C69 36 66 33 62 33 C60 36 55 35 53 32 C50 35 45 35 43 32 C40 35 35 36 33 34 C31 36 30 39 29 42 Z"
          fill={look.hair}
        />
      );
  }
}

/** `live` ajoute la bouche ouverte, pilotée par AnimatedPortrait pendant le cours. */
export function TeacherPortrait({ id, size = 56, live = false }: { id: string; size?: number; live?: boolean }) {
  const look = LOOKS[id] ?? FALLBACK;
  const clip = useId(); // le même prof peut être dessiné deux fois dans la page
  return (
    <svg className="teacher-portrait" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <clipPath id={clip}>
          <circle cx="50" cy="50" r="50" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect width="100" height="100" fill={look.bg} />
        <g className="head head-back"><HairBack look={look} /></g>
        {/* Épaules et cou */}
        <path d="M14 100 C16 80 30 74 50 74 C70 74 84 80 86 100 Z" fill={look.shirt} />
        <path d="M42 62 L58 62 L58 76 C54 80 46 80 42 76 Z" fill={look.skin} />
        <path d="M42 70 C46 73 54 73 58 70 L58 76 C54 79 46 79 42 76 Z" fill="#000" opacity="0.08" />
        {/* Visage et oreilles */}
        <g className="head">
        <ellipse cx="30" cy="48" rx="4" ry="6" fill={look.skin} />
        <ellipse cx="70" cy="48" rx="4" ry="6" fill={look.skin} />
        <ellipse cx="50" cy="46" rx="20" ry="23" fill={look.skin} />
        {look.beard === 'full' && (
          <path d="M31 48 C32 66 41 70 50 70 C59 70 68 66 69 48 C66 56 62 60 50 60 C38 60 34 56 31 48 Z" fill={look.hair} />
        )}
        {look.beard === 'stubble' && (
          <path d="M32 50 C33 64 42 69 50 69 C58 69 67 64 68 50 C64 58 58 61 50 61 C42 61 36 58 32 50 Z" fill={look.hair} opacity="0.35" />
        )}
        <HairFront look={look} />
        {/* Sourcils, yeux, nez, bouche */}
        <g className="brows" stroke={look.hair} strokeWidth="2" fill="none" strokeLinecap="round">
          <path d="M37 39 Q42 36 46 39" />
          <path d="M54 39 Q58 36 63 39" />
        </g>
        <g className="gaze">
          <g className="eyes">
            <ellipse cx="42" cy="45" rx="2.4" ry="2.8" fill="#2a1d18" />
            <ellipse cx="58" cy="45" rx="2.4" ry="2.8" fill="#2a1d18" />
            <circle cx="42.8" cy="44" r="0.8" fill="#fff" />
            <circle cx="58.8" cy="44" r="0.8" fill="#fff" />
          </g>
        </g>
        <path d="M50 47 Q48 53 51 54" stroke="#000" strokeOpacity="0.2" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        <path className="mouth-closed" d="M43 58 Q50 63 57 58" stroke={look.beard === 'full' ? '#d08a7c' : '#8a3b34'} strokeWidth="2.2" fill="none" strokeLinecap="round" />
        {live && (
          <g className="mouth-open" style={{ display: 'none' }}>
            <path className="mouth-lips" fill="#6b2430" stroke={look.beard === 'full' ? '#d08a7c' : '#a34a42'} strokeWidth="1.4" strokeLinejoin="round" />
            <rect className="mouth-teeth" rx="0.6" fill="#fff" />
          </g>
        )}
        <ellipse cx="36" cy="53" rx="3.5" ry="2" fill="#e8735a" opacity="0.18" />
        <ellipse cx="64" cy="53" rx="3.5" ry="2" fill="#e8735a" opacity="0.18" />
        {look.glasses && (
          <g stroke="#1e3a5f" strokeWidth="1.6" fill="none">
            <circle cx="42" cy="45" r="6" />
            <circle cx="58" cy="45" r="6" />
            <path d="M48 45 L52 45" />
          </g>
        )}
        </g>
      </g>
    </svg>
  );
}
