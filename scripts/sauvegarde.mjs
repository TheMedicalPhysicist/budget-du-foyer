// Sauvegarde mensuelle : copie les données du foyer (document principal et mois clôturés)
// dans foyer/principal/sauvegardes/AAAA-MM. Les 12 dernières sont gardées.
// Rien n'est écrit dans ce dépôt ni dans les journaux. Secret GitHub nécessaire : FIREBASE_SA.

import { versAppli } from '../src/lib/donnees.js';

const GARDER = 12;
const LIMITE = 900_000; // octets : un document Firestore ne peut pas dépasser 1 Mio.

/** Prépare le contenu de la sauvegarde (pur, testable sans base). */
export function preparer(principal, mois, maintenant = new Date()) {
  // Même format que « Télécharger une sauvegarde » dans l'appli, pour pouvoir la restaurer telle quelle.
  const { pea, ...reste } = versAppli(principal || {});
  const donnees = { ...reste, pea: { achats: pea.achats } };
  let texte = JSON.stringify({ ...donnees, moisClotures: mois });
  let avecMois = true;
  if (texte.length > LIMITE) { texte = JSON.stringify(donnees); avecMois = false; }
  if (texte.length > LIMITE) throw new Error('Données trop volumineuses pour une sauvegarde');
  const id = maintenant.toISOString().slice(0, 7);
  return { id, doc: { creeLe: maintenant.toISOString(), taille: texte.length, avecMois, donnees: texte } };
}

async function principalScript() {
  const { initializeApp, cert } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SA)) });
  const db = getFirestore();
  const ref = db.doc('foyer/principal');
  const snap = await ref.get();
  if (!snap.exists) { console.log('Aucune donnée à sauvegarder.'); return; }
  const mois = (await ref.collection('mois').get()).docs.map((d) => d.data());
  const { id, doc } = preparer(snap.data(), mois);
  await ref.collection('sauvegardes').doc(id).set(doc);
  const toutes = (await ref.collection('sauvegardes').get()).docs.map((d) => d.id).sort().reverse();
  for (const vieille of toutes.slice(GARDER)) await ref.collection('sauvegardes').doc(vieille).delete();
  console.log(`Sauvegarde ${id} enregistrée (${Math.round(doc.taille / 1024)} Ko${doc.avecMois ? '' : ', sans les mois clôturés'}).`);
}

if (import.meta.url === `file://${process.argv[1]}`) principalScript().catch((e) => { console.error('Échec de la sauvegarde :', e.message); process.exit(1); });
