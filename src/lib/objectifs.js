// Objectifs d'épargne (cagnottes) : progression, date d'arrivée estimée et effort mensuel pour tenir une échéance.
// Bilan de l'année : où est passé l'argent, les plus grosses hausses et ce que chacun a mis de côté.
// Alertes en cours de mois : un poste qui atteint 80 % de son budget.
import { opsDuMois, reelContrePrevu, depenseReelle, REMB } from './releves.js';

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

/** "2026-12" + k mois -> "AAAA-MM" */
export function ajouterMois(m, k) {
  const [y, mo] = m.split('-').map(Number);
  const t = y * 12 + (mo - 1) + k;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}
/** Nombre de mois entre deux "AAAA-MM" (b - a). */
export function ecartMois(a, b) {
  const [ya, ma] = a.split('-').map(Number);
  const [yb, mb] = b.split('-').map(Number);
  return (yb - ya) * 12 + (mb - ma);
}
/** "2029-03" -> "mars 2029" */
export const libelleMois = (m) => `${MOIS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;

/**
 * Nombre de mois pour passer de `solde` à `cible` en versant `mensuel` par mois, à `taux` annuel (décimal),
 * intérêts capitalisés chaque mois. 0 si déjà atteint, null si jamais (rien versé, ou au-delà de 100 ans).
 */
export function moisPourAtteindre(solde, mensuel, taux, cible) {
  let s = num(solde);
  const c = num(cible), m = num(mensuel), r = num(taux) / 12;
  if (s >= c) return 0;
  if (m <= 0 && (r <= 0 || s <= 0)) return null;
  for (let k = 1; k <= 1200; k++) {
    s = s * (1 + r) + m;
    if (s >= c - 0.005) return k;
  }
  return null;
}

/** Versement mensuel nécessaire pour atteindre `cible` en `mois` mois. */
export function versementPour(solde, cible, taux, mois) {
  const N = Math.max(1, Math.round(mois));
  const r = num(taux) / 12;
  const manque = num(cible) - num(solde) * Math.pow(1 + r, N);
  if (manque <= 0) return 0;
  return r === 0 ? manque / N : (manque * r) / (Math.pow(1 + r, N) - 1);
}

/**
 * État d'un objectif.
 * - lié à un placement (`placement` = id) : son solde, son versement mensuel et son taux net servent de base ;
 * - sinon : `deja` (déjà de côté) et `mensuel` saisis à la main, sans intérêts (ou `taux` en %).
 * `echeance` facultative ("AAAA-MM") : dit si l'on est dans les temps et combien verser pour y arriver.
 * `tauxNetDe(placement)` renvoie le taux net annuel (décimal) d'un placement.
 */
export function etatObjectif(o, savings, aujourdhui, tauxNetDe = (p) => num(p.rate) / 100) {
  const p = o.placement ? savings.find((x) => x.id === o.placement) : null;
  const cible = num(o.cible);
  const deja = p ? num(p.balance) : num(o.deja);
  const mensuel = p ? (o.mensuel === '' || o.mensuel == null ? num(p.monthly) : num(o.mensuel)) : num(o.mensuel);
  const taux = p ? tauxNetDe(p) : num(o.taux) / 100;
  const pct = cible > 0 ? Math.min(100, (deja / cible) * 100) : 0;
  const mois = cible > 0 ? moisPourAtteindre(deja, mensuel, taux, cible) : null;
  const arrivee = mois == null ? null : ajouterMois(aujourdhui, mois);
  const echeance = /^\d{4}-\d{2}$/.test(o.echeance || '') ? o.echeance : null;
  let besoin = null, aTemps = null;
  if (echeance && cible > 0 && mois !== 0) {
    const reste = ecartMois(aujourdhui, echeance);
    aTemps = arrivee != null && arrivee <= echeance;
    besoin = reste > 0 ? versementPour(deja, cible, taux, reste) : null;
  }
  return { cible, deja, mensuel, taux, pct, mois, arrivee, atteint: mois === 0, echeance, aTemps, besoin, placement: p };
}

/* ---------- Bilan de l'année ---------- */

/**
 * Bilan d'une année à partir des relevés (dépenses réelles par poste) et des mois clôturés (épargne).
 * `versCourant` : versements mensuels actuels par personne { flo, laura }, utilisés pour les mois
 * clôturés avant que la photo du mois ne les garde.
 */
export function bilanAnnee({ releves, moisClotures = [], annee, depenses = [], epargneActuelle = 0, versCourant = {}, moisActuel }) {
  const an = String(annee);
  const finAn = moisActuel && moisActuel.startsWith(an) ? moisActuel : `${an}-12`;
  const tous = Array.from({ length: Number(finAn.slice(5, 7)) }, (_, i) => `${an}-${String(i + 1).padStart(2, '0')}`);
  const avecReleves = tous.filter((m) => opsDuMois(releves, m).length > 0);

  // Où est passé l'argent : total réel par poste sur l'année.
  const parCat = {};
  const parMois = [];
  for (const m of avecReleves) {
    const comp = reelContrePrevu(opsDuMois(releves, m), depenses);
    for (const x of comp) {
      if (x.categorie === REMB || x.reel <= 0) continue;
      (parCat[x.categorie] ||= { categorie: x.categorie, total: 0, mois: {} });
      parCat[x.categorie].total += x.reel;
      parCat[x.categorie].mois[m] = x.reel;
    }
    parMois.push({ mois: m, total: depenseReelle(releves, m) });
  }
  const total = parMois.reduce((t, x) => t + x.total, 0);
  const prevuMois = depenses.reduce((t, d) => t + num(d.amount), 0);
  const categories = Object.values(parCat).sort((a, b) => b.total - a.total)
    .map((c) => ({ categorie: c.categorie, total: c.total, part: total > 0 ? c.total / total : 0, moyenne: c.total / Math.max(1, avecReleves.length) }));
  // Le mois en cours n'est pas fini : il ne compte pas pour le mois le plus cher ni pour les hausses.
  const complets = avecReleves.filter((m) => m !== moisActuel);
  const plusCher = parMois.filter((x) => x.mois !== moisActuel).reduce((a, x) => (!a || x.total > a.total ? x : a), null);

  // Plus grosses hausses : moyenne des 3 derniers mois contre celle des 3 premiers (il faut au moins 4 mois).
  let hausses = [];
  if (complets.length >= 4) {
    const k = Math.min(3, Math.floor(complets.length / 2));
    const debut = complets.slice(0, k), fin = complets.slice(-k);
    const moy = (c, ms) => ms.reduce((t, m) => t + (c.mois[m] || 0), 0) / ms.length;
    hausses = Object.values(parCat).map((c) => ({ categorie: c.categorie, avant: moy(c, debut), apres: moy(c, fin) }))
      .map((x) => ({ ...x, ecart: x.apres - x.avant }))
      .filter((x) => x.ecart >= 10 && x.apres > 0)
      .sort((a, b) => b.ecart - a.ecart).slice(0, 3)
      .map((x) => ({ ...x, debut, fin }));
  }
  // Postes au-dessus du budget sur l'année (réel contre prévu × nombre de mois importés).
  const prevuDe = (c) => depenses.filter((d) => d.label === c).reduce((t, d) => t + num(d.amount), 0);
  const depassements = categories.map((c) => ({ ...c, prevu: prevuDe(c.categorie) * avecReleves.length }))
    .filter((c) => c.prevu > 0 && c.total > c.prevu).map((c) => ({ ...c, ecart: c.total - c.prevu }))
    .sort((a, b) => b.ecart - a.ecart).slice(0, 3);

  // Épargne : versements de chacun sur l'année (photo du mois clôturé, sinon versement actuel) et évolution du total.
  const clos = Object.fromEntries(moisClotures.filter((x) => x.month?.startsWith(an)).map((x) => [x.month, x]));
  // Chacun : ses placements à lui, plus sa part (au prorata des salaires) des versements communs.
  const verse = { flo: 0, laura: 0 };
  for (const m of tous) {
    const c = clos[m];
    verse.flo += num(c?.versFlo ?? versCourant.flo);
    verse.laura += num(c?.versLaura ?? versCourant.laura);
  }
  const closTries = Object.values(clos).sort((a, b) => a.month.localeCompare(b.month));
  const premier = closTries[0];
  const derniere = moisActuel && moisActuel.startsWith(an) ? num(epargneActuelle) : num(closTries[closTries.length - 1]?.epargne ?? epargneActuelle);
  const evolution = premier ? { depuis: premier.month, avant: num(premier.epargne), apres: derniere, gain: derniere - num(premier.epargne) } : null;

  return {
    annee: Number(an), moisCouverts: avecReleves, moisComplets: complets.length, nbMois: tous.length, total, prevu: prevuMois * avecReleves.length,
    moyenne: avecReleves.length ? total / avecReleves.length : 0, categories, plusCher, hausses, depassements,
    verse: { ...verse, total: verse.flo + verse.laura }, evolution,
  };
}

/* ---------- Alerte à 80 % en cours de mois ---------- */

/**
 * Postes qui ont atteint `seuil` (80 %) de leur budget pendant le mois `mois`.
 * On ne surveille que les postes payés en plusieurs fois (courses, essence, restaurants…) :
 * un loyer ou un abonnement prélevé en une fois atteint 100 % d'un coup, sans que ce soit un dépassement.
 */
export function postesA80(ops, depenses, { seuil = 0.8, minOps = 2 } = {}) {
  const nb = {};
  for (const o of ops) if (o.montant < 0 && o.categorie !== 'Virements internes') nb[o.categorie] = (nb[o.categorie] || 0) + 1;
  return reelContrePrevu(ops, depenses)
    .filter((x) => x.prevu > 0 && x.categorie !== REMB && (nb[x.categorie] || 0) >= minOps && x.reel >= seuil * x.prevu)
    .map((x) => ({ ...x, pct: x.reel / x.prevu }));
}
