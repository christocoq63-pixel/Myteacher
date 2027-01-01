// Portraits dessinés des profs (SVG, aucun fichier image à charger).
// Chaque prof a son apparence : teint, coiffure, couleur de vêtement, accessoires.
//   shape « round » : vignette ronde sur fond clair ; « bust » : buste sans fond, posé sur la couleur de l'appli.

import type { CSSProperties } from 'react';

type Hair = 'long' | 'bob' | 'bun' | 'short' | 'buzz' | 'wavy';

type Look = {
  bg: string;
  skin: string;
  shade: string; // côté du visage à l'ombre
  hair: string;
  hairBack: string;
  style: Hair;
  shirt: string;
  shirtShade: string;
  tone: string; // part d'encre dans la peau, pour le look « Éditorial » en deux couleurs
  glasses?: boolean;
  beard?: 'full' | 'stubble';
};

const LOOKS: Record<string, Look> = {
  anna: { tone: '0%', bg: '#dfe4ff', skin: '#f7cfae', shade: '#e3a985', hair: '#f0b84f', hairBack: '#c98a2b', style: 'long', shirt: '#ffd9d2', shirtShade: '#f2b9ae' },
  claire: { tone: '16%', bg: '#ffe9c9', skin: '#d39a72', shade: '#b57b55', hair: '#3a2720', hairBack: '#241612', style: 'bob', shirt: '#ffe08a', shirtShade: '#efc65c', glasses: true },
  sophie: { tone: '34%', bg: '#d6f1e6', skin: '#97613f', shade: '#784a2e', hair: '#2a1c18', hairBack: '#1a1110', style: 'bun', shirt: '#c9f0e0', shirtShade: '#a2d9c4' },
  lukas: { tone: '0%', bg: '#e6e8f2', skin: '#f3c9a6', shade: '#dba47e', hair: '#a8733b', hairBack: '#86562a', style: 'short', shirt: '#f4f6ff', shirtShade: '#cfd6f3' },
  daniel: { tone: '42%', bg: '#ffe0e6', skin: '#7a4c30', shade: '#5e3822', hair: '#1c1413', hairBack: '#1c1413', style: 'buzz', shirt: '#ffc2cc', shirtShade: '#f09dac', beard: 'full' },
  mateo: { tone: '12%', bg: '#ffeccf', skin: '#d9a278', shade: '#bb8159', hair: '#43291a', hairBack: '#2f1c11', style: 'wavy', shirt: '#ffe1a8', shirtShade: '#f0c57a', beard: 'stubble' },
};

const FALLBACK: Look = LOOKS.anna;

/** Partie des cheveux dessinée derrière le visage. */
function HairBack({ look }: { look: Look }) {
  switch (look.style) {
    case 'long':
      return <path d="M86 150C76 70 108 30 152 30c48 0 76 40 68 120-3 38 20 62 12 116H70c-8-54 19-78 16-116z" className="p-hair2" fill={look.hairBack} />;
    case 'bob':
      return <path d="M86 150C78 70 108 32 152 32c46 0 76 40 68 118l6 60c-22 18-46 18-74 18s-50 0-72-18z" className="p-hair2" fill={look.hairBack} />;
    case 'bun':
      return <circle cx="152" cy="46" r="27" className="p-hair2" fill={look.hairBack} />;
    default:
      return null;
  }
}

/** Partie des cheveux dessinée devant le front. */
function HairFront({ look }: { look: Look }) {
  switch (look.style) {
    case 'long':
      return (
        <>
          <path d="M98 160C88 92 112 54 152 54s64 36 54 106c-5-30-16-50-36-64-18 16-42 22-58 28-8 8-11 20-14 36z" className="p-hair" fill={look.hair} />
          <path d="M98 160c-4 30-16 48-12 90-16-18-18-46-8-70 6-14 8-32 10-44zM206 160c4 30 14 50 10 92 18-22 20-50 12-72-6-14-10-30-12-40z" className="p-hair" fill={look.hair} />
        </>
      );
    case 'bob':
      return (
        <>
          <path d="M98 154C90 90 112 52 152 52s64 38 54 102c-3-18-8-32-16-42-26 4-52 2-74-2-10 10-15 24-18 42z" className="p-hair" fill={look.hair} />
          <path d="M99 148c-4 26-2 44 0 66-10-2-16-6-20-12 0-26 2-44 8-66zM205 148c4 26 2 44 0 66 10-2 16-6 20-12 0-26-2-44-8-66z" className="p-hair" fill={look.hair} />
        </>
      );
    case 'bun':
      return <path d="M101 144C94 92 118 58 152 58s58 34 49 86c-6-24-20-40-49-40s-45 16-51 40z" className="p-hair" fill={look.hair} />;
    case 'short':
      return <path d="M101 138C90 84 116 46 158 48c42 2 56 42 43 90-3-16-8-26-18-32-24 2-44-4-58-4-12 8-20 20-24 36z" className="p-hair" fill={look.hair} />;
    case 'buzz':
      return <path d="M103 130C100 84 122 60 152 60s52 24 48 70c-5-14-9-22-16-27-20-6-44-6-64 0-8 6-12 14-17 27z" className="p-hair" fill={look.hair} />;
    case 'wavy':
      return <path d="M100 144C84 108 94 74 118 64c10-18 36-22 50-10 26-4 44 18 40 44 6 14 2 32-6 46-2-16-7-27-15-33-8 6-18 4-24-4-8 8-20 8-27 0-6 8-15 9-22 5-8 8-12 18-14 32z" className="p-hair" fill={look.hair} />;
  }
}

/** `live` ajoute la bouche ouverte, pilotée par AnimatedPortrait pendant le cours. */
export function TeacherPortrait({ id, size, live = false, shape = 'round' }: { id: string; size?: number; live?: boolean; shape?: 'round' | 'bust' }) {
  const look = LOOKS[id] ?? FALLBACK;
  const round = shape === 'round';
  const lip = look.beard === 'full' ? '#d98f86' : '#b23a48';
  const ears = look.style !== 'long' && look.style !== 'bob';
  const beard = 'M105 140c2 52 22 76 46 76s44-24 46-76c-5 18-15 26-27 25-12-4-26-4-38 0-12 1-22-7-27-25z';
  return (
    <svg className={`teacher-portrait ${shape} ${look.beard === 'full' ? 'bearded' : ''}`} style={{ '--tone': look.tone } as CSSProperties} width={size} height={size} viewBox={round ? '36 18 230 230' : '0 0 300 320'} aria-hidden="true">
      {round && <rect x="36" y="18" width="230" height="230" className="p-bg" fill={look.bg} />}
      <g className="head"><HairBack look={look} /></g>
      {/* Épaules et cou, éclairés de la gauche */}
      <path d="M12 320c6-56 50-72 108-84h62c58 12 102 28 108 84z" className="p-shirt" fill={look.shirt} />
      <path d="M182 236c58 12 102 28 108 84h-78c4-36-8-62-30-84z" className="p-shirt2" fill={look.shirtShade} />
      <path d="M126 188v44c-6 4-10 6-14 8 10 26 24 38 40 38s30-12 38-38c-4-2-8-4-14-8v-44z" className="p-skin" fill={look.skin} />
      <path d="M126 196c14 22 36 22 50 2v26c-16 14-38 10-50-8z" className="p-shade" fill={look.shade} />
      <g className="head">
        {ears && <><ellipse cx="104" cy="144" rx="9" ry="13" className="p-skin" fill={look.skin} /><ellipse cx="198" cy="144" rx="9" ry="13" className="p-shade" fill={look.shade} /></>}
        <path d="M105 128c0-42 18-60 46-60s46 18 46 60c0 46-22 80-46 80s-46-34-46-80z" className="p-skin" fill={look.skin} />
        <path d="M172 72c16 8 25 26 25 56 0 46-22 80-46 80 22-22 32-76 21-136z" className="p-shade" fill={look.shade} opacity="0.5" />
        {look.beard && <path d={beard} className="p-hair" fill={look.hair} opacity={look.beard === 'full' ? 1 : 0.28} />}
        <HairFront look={look} />
        <g className="brows p-line" stroke={look.hairBack} strokeWidth="4" fill="none" strokeLinecap="round">
          <path d="M118 124q9-7 18-2" />
          <path d="M164 122q9-5 18 2" />
        </g>
        <g className="gaze">
          <g className="eyes p-ink" fill="#241813">
            <ellipse cx="128" cy="140" rx="4.8" ry="5.800" />
            <ellipse cx="174" cy="140" rx="4.8" ry="5.800" />
          </g>
        </g>
        <path d="M151 142c-3 10-5 14 2 17" className="p-nose" stroke={look.shade} strokeWidth="3.400" fill="none" strokeLinecap="round" />
        <ellipse cx="118" cy="160" rx="9" ry="5" fill="#e8735a" opacity="0.2" />
        <ellipse cx="184" cy="160" rx="9" ry="5" fill="#e8735a" opacity="0.2" />
        <g className="mouth-closed">
          <path d="M132 174c12 5 26 5 38 0-4 14-12 19-19 19s-15-5-19-19z" className="p-lip" fill={lip} />
          <path d="M137 177c10 3 18 3 28 0-2 5-25 5-28 0z" fill="#fff" />
        </g>
        {live && (
          <g className="mouth-open" style={{ display: 'none' }}>
            <path className="mouth-lips" fill="#6b2430" stroke={lip} strokeWidth="3.500" strokeLinejoin="round" />
            <rect className="mouth-teeth" rx="1.500" fill="#fff" />
          </g>
        )}
        {look.glasses && (
          <g className="p-line" stroke="#2b2d38" strokeWidth="3.400" fill="none">
            <circle cx="128" cy="141" r="16" />
            <circle cx="174" cy="141" r="16" />
            <path d="M144 139q7-4 14 0" />
          </g>
        )}
      </g>
    </svg>
  );
}
