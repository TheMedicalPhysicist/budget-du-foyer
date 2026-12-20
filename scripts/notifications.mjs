// Notifications sur les téléphones du foyer (Firebase Cloud Messaging) :
// rappel de clôture du mois, alerte quand un poste atteint 80 % de son budget en cours de mois,
// alerte quand un poste dépasse le budget sur le dernier relevé importé, et bilan de l'année fin décembre.
// Chaque alerte n'est envoyée qu'une fois (mémorisée dans notifs.envoyees). Secret GitHub : FIREBASE_SA.
import { versAppli } from '../src/lib/donnees.js';
import { moisReleves, opsDuMois, reelContrePrevu, achatsApplePay, categoriser, fusionner } from '../src/lib/releves.js';
import { postesA80 } from '../src/lib/objectifs.js';

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const nomMois = (m) => MOIS[Number(m.slice(5, 7)) - 1];
const euros = (v) => Math.round(v).toLocaleString('fr-FR') + ' €';
const pourcent = (v) => Math.round(v * 100) + ' %';
const precedent = (m) => { const [y, mo] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mo - 2, 1)); return d.toISOString().slice(0, 7); };

/** Liste des notifications à envoyer (pure, testable sans base). */
export function aEnvoyer(principal, moisClotures, maintenant = new Date(), applepay = []) {
  const d = versAppli(principal || {});
  // Achats Apple Pay pas encore rangés par l'appli (elle les range à l'ouverture) : comptés aussi.
  if (applepay.length) {
    const postes = [...new Set(d.expenses.map((x) => x.label).filter(Boolean))];
    const regles = Object.fromEntries(d.regles.map((r) => [r.mot, r.cat]));
    const ajout = achatsApplePay(applepay, (o) => categoriser(o, postes, regles), maintenant.toISOString().slice(0, 10));
    d.releves = { ...d.releves };
    for (const [k, ops] of Object.entries(ajout)) d.releves[k] = { ...d.releves[k], ops: fusionner(d.releves[k]?.ops, ops) };
  }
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
  const depasses = mois ? reelContrePrevu(opsDuMois(d.releves, mois), d.expenses).filter((x) => x.depasse) : [];

  // 80 % du budget atteint pendant le mois en cours (achats Apple Pay et relevés déjà importés),
  // pour les postes payés en plusieurs fois. Un poste déjà dépassé reçoit l'alerte de dépassement à la place.
  const finDuMois = new Date(paris.getFullYear(), paris.getMonth() + 1, 0).getDate();
  const reste = finDuMois - jour;
  const a80 = postesA80(opsDuMois(d.releves, courant), d.expenses)
    .filter((x) => !x.depasse && !envoyees[`seuil80-${courant}-${x.categorie}`]);
  if (a80.length === 1) {
    const x = a80[0];
    out.push({
      cle: `seuil80-${courant}-${x.categorie}`, title: `${x.categorie} : ${pourcent(x.pct)} du budget`,
      body: `${euros(x.reel)} dépensés sur ${euros(x.prevu)} prévus en ${nomMois(courant)}` + (reste > 0 ? `, et il reste ${reste} jour${reste > 1 ? 's' : ''}.` : '.'), tag: 'seuil80',
    });
  } else if (a80.length > 1) {
    out.push({
      cle: a80.map((x) => `seuil80-${courant}-${x.categorie}`), title: `${a80.length} postes à plus de 80 % du budget`,
      body: `En ${nomMois(courant)} : ` + a80.map((x) => `${x.categorie} (${pourcent(x.pct)})`).join(', ') + (reste > 0 ? `. Il reste ${reste} jour${reste > 1 ? 's' : ''}.` : '.'), tag: 'seuil80',
    });
  }

  if (mois) {
    const nouveaux = depasses.filter((x) => !envoyees[`depasse-${mois}-${x.categorie}`]);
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

  // Bilan de l'année : du 28 décembre au 10 janvier.
  const anBilan = paris.getMonth() === 11 ? paris.getFullYear() : paris.getFullYear() - 1;
  const periodeBilan = (paris.getMonth() === 11 && jour >= 28) || (paris.getMonth() === 0 && jour <= 10);
  if (periodeBilan && !envoyees[`bilan-${anBilan}`]) {
    out.push({ cle: `bilan-${anBilan}`, title: `Votre bilan ${anBilan} est prêt`, body: "Où est passé l'argent, les plus grosses hausses et ce que chacun a épargné.", tag: 'bilan', url: './?bilan' });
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
  const applepay = (await ref.collection('applepay').get()).docs.map((x) => x.data());
  const forcer = process.env.TEST === 'oui';
  const liste = forcer ? [{ cle: null, title: 'Budget du foyer', body: 'Test : les notifications fonctionnent sur cet appareil.', tag: 'test' }] : aEnvoyer(snap.data(), mois, new Date(), applepay);
  if (!liste.length) return console.log('Rien à envoyer aujourd\'hui.');
  const maj = {};
  let ok = 0;
  for (const n of liste) {
    const res = await getMessaging().sendEach(appareils.map(([, a]) => ({
      token: a.jeton, data: { title: n.title, body: n.body, tag: n.tag, url: n.url || './' }, webpush: { headers: { Urgency: 'high' } },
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
