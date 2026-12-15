import { createRoot } from 'react-dom/client';
import Racine from './Racine.jsx';
import './styles.css';
import './theme.js';

createRoot(document.getElementById('root')).render(<Racine />);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
