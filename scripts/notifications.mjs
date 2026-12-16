// Notifications sur les téléphones du foyer (Firebase Cloud Messaging) :
// rappel de clôture du mois, et alerte quand un poste dépasse le budget sur le dernier relevé importé.
// Chaque alerte n'est envoyée qu'une fois (mémorisée dans notifs.envoyees). Secret GitHub : FIREBASE_SA.
import { versAppli } from '../src/lib/donnees.js';
import { moisReleves, opsDuMois, reelContrePrevu } from '../src/lib/releves.js';

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const nomMois = (m) => MOIS[Number(m.slice(5, 7)) - 1];
const euros = (v) => Math.round(v).toLocaleString('fr-FR') + ' €';
const precedent = (m) => { const [y, mo] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mo - 2, 1)); return d.toISOString().slice(0, 7); };

/** Liste des notifications à envoyer (pure, testable sans base). */
export function aEnvoyer(principal, moisClotures, maintenant = new Date()) {
  const d = versAppli(principal || {});
  const envoyees = principal?.notifs?.envoyees || {};
  const paris = new Date(maintenant.toLocaleString('en-US', { timeZone: 'Europe/Paris' }));
  const courant = `${paris.getFullYear()}-${String(paris.getMonth() + 1).padStart(2, '0')}`;
  const jour = paris.getDate();
  const out = [];

  // Rappel de clôture : du 1er au 10 du mois, si le mois dernier n'est pas clôturé.
  const dernier = precedent(courant);
  const clos = new Set(moisClotures.map((x) => x.month));
  if (jour <= 10 && !clos.has(dernier) && !envoyees[`cloture-${dernier}`]) {
    out.push({ cle: `cloture-${dernier}`, title: `Clôturer ${nomMois(dernier)}`, body: `Importez les relevés de ${nomMois(dernier)} et validez le mois dans l'appli.`, tag: 'cloture' });
  }

  // Dépassements sur le dernier mois de relevés importé.
  const mois = moisReleves(d.releves)[0];
  if (mois) {
    const nouveaux = reelContrePrevu(opsDuMois(d.releves, mois), d.expenses)
      .filter((x) => x.depasse && !envoyees[`depasse-${mois}-${x.categorie}`]);
    if (nouveaux.length === 1) {
      const x = nouveaux[0];
      out.push({ cle: `depasse-${mois}-${x.categorie}`, title: `${x.categorie} : budget dépassé`, body: `${euros(x.reel)} dépensés en ${nomMois(mois)} pour ${euros(x.prevu)} prévus (+ ${euros(x.reel - x.prevu)}).`, tag: 'depasse' });
    } else if (nouveaux.length > 1) {
      out.push({
        cle: nouveaux.map((x) => `depasse-${mois}-${x.categorie}`), title: `${nouveaux.length} postes au-dessus du budget`,
        body: `En ${nomMois(mois)} : ` + nouveaux.map((x) => `${x.categorie} (+ ${euros(x.reel - x.prevu)})`).join(', ') + '.', tag: 'depasse',
      });
    }
  }
  return out;
}

async function principalScript() {
  const { initializeApp, cert } = await import('firebase-admin/app');
  const { getFirestore, FieldValue } = await import('firebase-admin/firestore');
  const { getMessaging } = await import('firebase-admin/messaging');
  initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SA)) });
  const ref = getFirestore().doc('foyer/principal');
  const snap = await ref.get();
  if (!snap.exists) return console.log('Aucune donnée.');
  const appareils = Object.entries(snap.data().notifs?.appareils || {});
  if (!appareils.length) return console.log('Aucun appareil inscrit aux notifications.');
  const mois = (await ref.collection('mois').get()).docs.map((x) => x.data());
  const forcer = process.env.TEST === 'oui';
  const liste = forcer ? [{ cle: null, title: 'Budget du foyer', body: 'Test : les notifications fonctionnent sur cet appareil.', tag: 'test' }] : aEnvoyer(snap.data(), mois);
  if (!liste.length) return console.log('Rien à envoyer aujourd\'hui.');
  const maj = {};
  let ok = 0;
  for (const n of liste) {
    const res = await getMessaging().sendEach(appareils.map(([, a]) => ({
      token: a.jeton, data: { title: n.title, body: n.body, tag: n.tag, url: './' }, webpush: { headers: { Urgency: 'high' } },
    })));
    res.responses.forEach((r, i) => {
      if (r.success) ok += 1;
      else if (/registration-token-not-registered|invalid-registration-token|invalid-argument/.test(r.error?.code || '')) maj[`notifs.appareils.${appareils[i][0]}`] = FieldValue.delete();
    });
    for (const c of [n.cle].flat().filter(Boolean)) maj[`notifs.envoyees.${c.replace(/[.~*/[\]]/g, '_')}`] = new Date().toISOString();
  }
  if (Object.keys(maj).length) await ref.update(maj);
  console.log(`${liste.length} notification(s), ${ok} envoi(s) réussi(s) sur ${appareils.length} appareil(s).`);
}

if (import.meta.url === `file://${process.argv[1]}`) principalScript().catch((e) => { console.error('Échec :', e.message); process.exit(1); });
