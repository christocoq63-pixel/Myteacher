import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';

// Pas de <StrictMode> : en développement il monterait l'écran de cours deux fois,
// ce qui ouvrirait deux sessions (et deux factures) par cours.
createRoot(document.getElementById('root')!).render(<App />);
