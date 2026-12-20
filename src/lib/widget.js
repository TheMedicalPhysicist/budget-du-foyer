// Widget iPhone : l'appli tient à jour un petit résumé (foyer/principal/widget/<clé>),
// lisible sans connexion par quiconque connaît la clé (longue et aléatoire), et seulement lui.
// Le widget est un script pour l'app gratuite Scriptable, généré ici avec la clé du foyer.
import { firebaseConfig } from '../config.js';
import { depenseReelle, opsDuMois, reelContrePrevu } from './releves.js';

/** Clé aléatoire de 32 caractères. */
export function nouvelleCle() {
  const a = new Uint8Array(32);
  crypto.getRandomValues(a);
  return Array.from(a, (x) => 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'[x % 56]).join('').slice(0, 32);
}

const r = (v) => Math.round(Number(v) || 0);

/** Résumé envoyé au widget : seulement des totaux, aucun libellé d'opération. */
export function resumeWidget({ b, s, e, releves, depenses, mois }) {
  const ops = opsDuMois(releves, mois);
  return {
    mois,
    resteFlo: r(b.resteFlo), resteLaura: r(b.resteLaura),
    salaireFlo: r(s.salaryFlo), salaireLaura: r(s.salaryLaura),
    epargne: r(e.total),
    depenseMois: r(depenseReelle(releves, mois)), prevuMois: r(b.total),
    postesDepasses: ops.length ? reelContrePrevu(ops, depenses).filter((x) => x.depasse).length : 0,
  };
}

/** Adresse de lecture du résumé (API REST de Firestore, sans connexion). */
export const adresseWidget = (cle) => `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents/foyer/principal/widget/${cle}?key=${firebaseConfig.apiKey}`;

/** Script complet à coller dans Scriptable. */
export function scriptWidget(cle, appli = 'https://themedicalphysicist.github.io/budget-du-foyer/') {
  return `// Budget du foyer : widget pour l'écran d'accueil (app Scriptable)
// Généré par l'appli Budget du foyer. Ne partagez pas ce script : il contient la clé du widget.
const ADRESSE = ${JSON.stringify(adresseWidget(cle))};
const APPLI = ${JSON.stringify(appli)};

const MOIS = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
const euros = (v) => Math.round(v).toLocaleString('fr-FR').replace(/\\u202f|\\u00a0/g, ' ') + ' €';
const valeur = (f) => f ? Number(f.integerValue ?? f.doubleValue ?? f.stringValue ?? 0) : 0;
const texte = (f) => f ? (f.stringValue ?? '') : '';

async function lire() {
  try {
    const req = new Request(ADRESSE);
    req.timeoutInterval = 15;
    const j = await req.loadJSON();
    if (!j.fields) throw new Error(j.error?.message || 'vide');
    const f = j.fields;
    const d = { mois: texte(f.mois), maj: texte(f.maj) };
    for (const k of ['resteFlo','resteLaura','salaireFlo','salaireLaura','epargne','depenseMois','prevuMois','postesDepasses']) d[k] = valeur(f[k]);
    Keychain.set('budget-foyer-widget', JSON.stringify(d));
    return d;
  } catch (err) {
    // Hors ligne : on garde le dernier résumé reçu.
    if (Keychain.contains('budget-foyer-widget')) return { ...JSON.parse(Keychain.get('budget-foyer-widget')), ancien: true };
    return { erreur: String(err.message || err) };
  }
}

const FOND = new LinearGradient();
FOND.colors = [new Color('#1B2340'), new Color('#0E1222')];
FOND.locations = [0, 1];
const BLANC = Color.white(), MUET = new Color('#A9B1CC'), FLO = new Color('#7FA2FF'), LAURA = new Color('#FFB86B'), ROUGE = new Color('#FF7A7A'), VERT = new Color('#5BD6A0');

function ligne(w, nom, couleur, montant, salaire, grand) {
  const s = w.addStack(); s.layoutVertically();
  const t = s.addText(nom); t.font = Font.semiboldSystemFont(grand ? 13 : 11); t.textColor = couleur;
  const v = s.addText(euros(montant)); v.font = Font.boldRoundedSystemFont(grand ? 26 : 20); v.textColor = montant < 0 ? ROUGE : BLANC; v.minimumScaleFactor = 0.6;
  if (salaire > 0) { const p = s.addText(Math.round(montant / salaire * 100) + ' % du salaire'); p.font = Font.systemFont(10); p.textColor = MUET; }
}

async function construire() {
  const d = await lire();
  const w = new ListWidget();
  w.backgroundGradient = FOND;
  w.url = APPLI;
  w.setPadding(14, 14, 14, 14);
  w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000);
  const titre = w.addText('RESTE À VIVRE');
  titre.font = Font.heavySystemFont(10); titre.textColor = MUET;
  w.addSpacer(6);
  if (d.erreur) {
    const t = w.addText("Ouvrez l'appli du budget une fois, puis réessayez."); t.font = Font.systemFont(12); t.textColor = BLANC;
    return w;
  }
  const famille = config.widgetFamily || 'medium';
  if (famille === 'small') {
    ligne(w, 'Flo', FLO, d.resteFlo, 0, false);
    w.addSpacer(4);
    ligne(w, 'Laura', LAURA, d.resteLaura, 0, false);
  } else {
    const rang = w.addStack();
    const a = rang.addStack(); ligne(a, 'Flo', FLO, d.resteFlo, d.salaireFlo, true);
    rang.addSpacer();
    const b = rang.addStack(); ligne(b, 'Laura', LAURA, d.resteLaura, d.salaireLaura, true);
    w.addSpacer();
    const nomMois = d.mois ? MOIS[Number(d.mois.slice(5, 7)) - 1] : '';
    const bas = w.addStack(); bas.centerAlignContent();
    const dep = bas.addText(d.depenseMois > 0 ? 'Dépensé en ' + nomMois + ' : ' + euros(d.depenseMois) + ' / ' + euros(d.prevuMois) : 'Épargne : ' + euros(d.epargne));
    dep.font = Font.mediumSystemFont(11); dep.textColor = d.depenseMois > d.prevuMois ? ROUGE : MUET; dep.lineLimit = 1; dep.minimumScaleFactor = 0.7;
    if (d.postesDepasses > 0) { bas.addSpacer(); const x = bas.addText('⚠︎ ' + d.postesDepasses); x.font = Font.boldSystemFont(11); x.textColor = ROUGE; }
  }
  w.addSpacer(famille === 'small' ? null : 2);
  if (d.ancien) { const o = w.addText('Hors ligne'); o.font = Font.systemFont(9); o.textColor = MUET; }
  return w;
}

const w = await construire();
if (config.runsInWidget) Script.setWidget(w);
else await w.presentMedium();
Script.complete();
`;
}
