import { createRoot } from 'react-dom/client';
import '@fontsource-variable/albert-sans';
import '@fontsource-variable/figtree';
import '@fontsource-variable/instrument-sans';
import '@fontsource-variable/newsreader';
import './index.css';
import App from './App.tsx';
import { listenForInstall } from './install';
import { loadLocalPrefs } from './prefs';
import { applyTheme } from './theme';

applyTheme(loadLocalPrefs().extras); // avant le premier affichage, connexion comprise
listenForInstall();

// Pas de <StrictMode> : en développement il monterait l'écran de cours deux fois,
// ce qui ouvrirait deux sessions (et deux factures) par cours.
createRoot(document.getElementById('root')!).render(<App />);
