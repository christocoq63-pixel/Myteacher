// Langue de l'interface. Le texte français sert de clé : un texte sans traduction reste en français.
// Traductions : dict.json, une ligne par texte, dans l'ordre de ORDER. Contrôle : npm run check:i18n
import { Fragment, type ReactNode, useSyncExternalStore } from 'react';
import dict from './dict.json' with { type: 'json' };

export type Ui = 'fr' | 'en' | 'es' | 'pt' | 'de';
const ORDER: Ui[] = ['en', 'es', 'pt', 'de'];
export const UI_LANGS: { id: Ui; label: string }[] = [
  { id: 'fr', label: 'Français' },
  { id: 'en', label: 'English' },
  { id: 'es', label: 'Español' },
  { id: 'pt', label: 'Português' },
  { id: 'de', label: 'Deutsch' },
];
const LOCALES: Record<Ui, string> = { fr: 'fr-FR', en: 'en-GB', es: 'es-ES', pt: 'pt-BR', de: 'de-DE' };
const DICT = dict as Record<string, string[]>;
const KEY = 'ui:lang'; // langue de l'interface sur cet appareil
const PICKED = 'ui:picked'; // choisie par l'élève, pas encore enregistrée dans son compte

const valid = (v: string | null | undefined): Ui | null => UI_LANGS.find((l) => l.id === v)?.id ?? null;
const fromBrowser = () => navigator.languages.map((l) => valid(l.slice(0, 2))).find(Boolean) ?? 'fr';

let ui: Ui = valid(localStorage.getItem(KEY)) ?? fromBrowser();
document.documentElement.lang = ui;
const listeners = new Set<() => void>();

export const currentUi = () => ui;
export const uiKnown = () => valid(localStorage.getItem(KEY)) !== null;
export const locale = () => LOCALES[ui];

export function setUi(value: string): void {
  const next = valid(value);
  if (!next) return;
  localStorage.setItem(KEY, next);
  if (next === ui) return;
  ui = next;
  document.documentElement.lang = ui;
  listeners.forEach((l) => l());
}

/** Choix fait par l'élève avant que son compte soit chargé : il sera enregistré dans son compte. */
export function pickUi(value: Ui): void {
  localStorage.setItem(PICKED, value);
  setUi(value);
}
export const pickedUi = () => valid(localStorage.getItem(PICKED));
export const forgetPickedUi = () => localStorage.removeItem(PICKED);

/** À appeler tout en haut de l'appli : tout se redessine quand la langue change. */
export const useUi = () =>
  useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, currentUi);

type Params = Record<string, string | number>;

/** Traduit un texte ; {nom} est remplacé par sa valeur. */
export function t(text: string, params?: Params): string {
  const out = ui === 'fr' ? text : (DICT[text]?.[ORDER.indexOf(ui)] ?? text);
  return params ? out.replace(/\{(\w+)\}/g, (all, k: string) => String(params[k] ?? all)) : out;
}

/** Comme t, avec **gras** et des morceaux d'écran dans les paramètres. */
export function rich(text: string, params: Record<string, ReactNode> = {}): ReactNode {
  const fill = (s: string) => s.split(/(\{\w+\})/).map((p, i) => <Fragment key={i}>{/^\{\w+\}$/.test(p) ? params[p.slice(1, -1)] : p}</Fragment>);
  return t(text).split('**').map((p, i) => (i % 2 ? <b key={i}>{fill(p)}</b> : <Fragment key={i}>{fill(p)}</Fragment>));
}

/** Nom de langue ou de jour au milieu d'une phrase : sans majuscule, sauf en anglais et en allemand. */
export const low = (s: string) => (ui === 'en' || ui === 'de' ? s : s.toLowerCase());
