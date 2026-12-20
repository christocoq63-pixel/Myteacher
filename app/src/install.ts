// Installer le site comme une application (PC, Android, iPhone).
import { useSyncExternalStore } from 'react';

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

let offer: InstallEvent | null = null; // proposé par Chrome et Edge quand l'installation est possible
let installed = window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

/** À appeler au démarrage : le navigateur n'envoie sa proposition qu'une fois. */
export function listenForInstall(): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    offer = e as InstallEvent;
    changed();
  });
  window.addEventListener('appinstalled', () => {
    offer = null;
    installed = true;
    changed();
  });
  if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useInstalled = () => useSyncExternalStore(subscribe, () => installed);
export const useCanPrompt = () => useSyncExternalStore(subscribe, () => offer !== null);

/** Ouvre la fenêtre d'installation du navigateur. */
export async function promptInstall(): Promise<void> {
  const event = offer;
  if (!event) return;
  offer = null; // ne sert qu'une fois
  await event.prompt();
  await event.userChoice;
  changed();
}

/** Marche à suivre quand le navigateur n'a pas de bouton d'installation. */
export function installSteps(): { where: string; steps: string[] } {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) {
    return { where: 'Sur iPhone ou iPad', steps: ['Touche le bouton Partager du navigateur (le carré avec une flèche vers le haut).', 'Choisis « Sur l’écran d’accueil ».', 'Touche « Ajouter ».'] };
  }
  if (/Android/.test(ua)) {
    return { where: 'Sur Android', steps: ['Ouvre le menu du navigateur (les trois points).', 'Choisis « Installer l’application » ou « Ajouter à l’écran d’accueil ».', 'Confirme avec « Installer ».'] };
  }
  if (/Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Firefox/.test(ua)) {
    return { where: 'Sur Mac, avec Safari', steps: ['Ouvre le menu « Fichier ».', 'Choisis « Ajouter au Dock ».', 'Confirme avec « Ajouter ».'] };
  }
  if (/Firefox/.test(ua)) return { where: 'Sur ordinateur', steps: ['Firefox ne propose pas toujours l’installation.', 'Ouvre MyTeacher dans Chrome ou Edge.', 'Reviens sur cette page et touche « Installer ».'] };
  return { where: 'Sur ordinateur, avec Chrome ou Edge', steps: ['Regarde à droite de la barre d’adresse.', 'Clique sur l’icône d’installation (un écran avec une flèche).', 'Confirme avec « Installer ».'] };
}
