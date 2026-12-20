// Apparence de l'appli, choisie par l'élève dans « Mon compte » : un look (réglage « look »)
// et, pour chaque look, une de ses quatre couleurs (réglage « theme:<look> »).
//   brand : couleur profonde, lisible sous du texte blanc ; soft : teinte claire, sous du texte foncé.
export type LookId = 'face' | 'parcours' | 'editorial';
export type Color = { id: string; label: string; brand: string; soft: string };

export const LOOKS: { id: LookId; label: string; hint: string; colors: Color[] }[] = [
  {
    id: 'face', label: 'Face à face', hint: 'Le prof en grand, on ouvre et on parle',
    colors: [
      { id: 'blue', label: 'Bleu', brand: '#2742f5', soft: '#e9ecff' },
      { id: 'teal', label: 'Vert', brand: '#0a7d6c', soft: '#ddf2ee' },
      { id: 'pink', label: 'Framboise', brand: '#cf2c65', soft: '#fde6ee' },
      { id: 'graphite', label: 'Graphite', brand: '#2b2d38', soft: '#e9eaef' },
    ],
  },
  {
    id: 'parcours', label: 'Parcours du jour', hint: 'Ta journée en étapes, ta semaine en haut',
    colors: [
      { id: 'pine', label: 'Sapin et pêche', brand: '#0d4a48', soft: '#ffb58c' },
      { id: 'plum', label: 'Prune et jaune', brand: '#3d2352', soft: '#ffd166' },
      { id: 'navy', label: 'Marine et rose', brand: '#1d3557', soft: '#f5a3c0' },
      { id: 'earth', label: 'Terre et menthe', brand: '#5a2a1e', soft: '#a9dbc8' },
    ],
  },
  {
    id: 'editorial', label: 'Éditorial', hint: 'Grands titres, calme, comme un magazine',
    colors: [
      { id: 'burgundy', label: 'Bordeaux', brand: '#6b1232', soft: '#f8dde3' },
      { id: 'ocean', label: 'Océan', brand: '#143c8c', soft: '#dbe6fb' },
      { id: 'forest', label: 'Forêt', brand: '#1e4d3a', soft: '#dcebdd' },
      { id: 'night', label: 'Encre', brand: '#26242b', soft: '#ece8ee' },
    ],
  },
];

export const LOOK = 'look';
const DEFAULT_LOOK: LookId = 'parcours'; // tant que l'élève n'a pas choisi
export const colorKey = (look: string) => `theme:${look}`;

/** Look et couleur choisis, d'après les réglages de l'élève. */
export function readTheme(extras: Record<string, string>) {
  const look = LOOKS.find((l) => l.id === (extras[LOOK] ?? DEFAULT_LOOK)) ?? LOOKS.find((l) => l.id === DEFAULT_LOOK)!;
  return { look, color: look.colors.find((c) => c.id === extras[colorKey(look.id)]) ?? look.colors[0] };
}

export function applyTheme(extras: Record<string, string>): void {
  const { look, color } = readTheme(extras);
  const root = document.documentElement;
  root.dataset.look = look.id;
  root.style.setProperty('--brand', color.brand);
  root.style.setProperty('--soft', color.soft);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', look.id === 'editorial' ? '#ffffff' : color.brand);
}
