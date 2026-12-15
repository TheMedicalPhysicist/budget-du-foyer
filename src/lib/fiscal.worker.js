// Les calculs de l'Urssaf prennent une seconde ou deux : ils tournent à part pour ne pas bloquer l'écran.
import { calculer } from './fiscal.js';
self.onmessage = (ev) => {
  const { id, params } = ev.data;
  try { self.postMessage({ id, resultat: calculer(params) }); } catch (e) { self.postMessage({ id, erreur: e.message || String(e) }); }
};
