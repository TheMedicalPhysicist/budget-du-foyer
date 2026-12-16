import { createRoot } from 'react-dom/client';
import Racine from './Racine.jsx';
import './styles.css';
import './theme.js';

createRoot(document.getElementById('root')).render(<Racine />);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}

// Bloque le zoom à deux doigts (Safari ignore user-scalable=no).
['gesturestart', 'gesturechange', 'gestureend'].forEach((t) => document.addEventListener(t, (e) => e.preventDefault(), { passive: false }));
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
