// Icônes au trait (24 × 24), de la couleur du texte autour d'elles.
const PATHS = {
  mask: 'M4 5c5 2 11 2 16 0v7c0 5-4 8-8 8s-8-3-8-8zM8 10h2M14 10h2M9 15c2 1.5 4 1.5 6 0',
  words: 'M5 4h14v16H5zM9 8h6M9 12h6M9 16h3',
  pen: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  book: 'M3 5h6a3 3 0 0 1 3 3v12a3 3 0 0 0-3-2H3zM21 5h-6a3 3 0 0 0-3 3v12a3 3 0 0 1 3-2h6z',
  translate: 'M4 6h9M8.5 4v2M6 14c3-1 5-4 5.5-8M6 9c1 2.5 3 4 5.5 5M12 20l4-10 4 10M13.5 17h5',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  mic: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  micOff: 'M9 9v2a3 3 0 0 0 5 2.2M15 9.5V6a3 3 0 0 0-5.7-1.3M5 11a7 7 0 0 0 11.5 5.400M19 11a7 7 0 0 1-.6 2.800M12 18v3M4 4l16 16',
  close: 'M6 6l12 12M18 6L6 18',
  user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c1.5-4 4.5-6 8-6s6.5 2 8 6',
  home: 'M4 11l8-7 8 7v9H4z',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  target: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  sound: 'M4 10v4h4l5 4V6l-5 4zM16.500 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11',
  mute: 'M4 10v4h4l5 4V6l-5 4zM17 10l4 4M21 10l-4 4',
  chat: 'M4 5h16v11H11l-5 4v-4H4z',
  repeat: 'M4 11a7 7 0 0 1 12-4.500L19 9M19 4v5h-5M20 13a7 7 0 0 1-12 4.500L5 15M5 20v-5h5',
  check: 'M5 12l5 5 9-10',
  trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',
  mail: 'M3 6h18v12H3zM3 7l9 7 9-7',
  play: 'M7 5l12 7-12 7z',
  pause: 'M8 5v14M16 5v14',
  stop: 'M6 6h12v12H6z',
  bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.500c.8.8 1 1.500 1 2.500h6c0-1 .2-1.700 1-2.500A6 6 0 0 0 12 3z',
};
export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 22, width = 1.8 }: { name: IconName; size?: number; width?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
