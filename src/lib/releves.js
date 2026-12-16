// Lecture des relevés bancaires (CSV exportés par les banques françaises) et classement automatique.

/** Découpe une ligne CSV en respectant les guillemets. */
function decouper(ligne, sep) {
  const out = []; let cur = ''; let q = false;
  for (let i = 0; i < ligne.length; i++) {
    const c = ligne[i];
    if (c === '"') { if (q && ligne[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
    else if (c === sep && !q) { out.push(cur.trim()); cur = ''; }
    else cur += c;
  }
  out.push(cur.trim());
  return out;
}

/** "1 234,56 €" -> 1234.56 ; "-12.30" -> -12.3 ; "" -> null */
export function lireMontant(t) {
  if (t == null) return null;
  let s = String(t).replace(/[\s  €EUR]/gi, '').replace(/^\+/, '');
  if (!s) return null;
  if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (s.includes(',')) s = s.replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** "15/12/2026", "15-12-26", "2026-12-15" -> "2026-12-15" */
export function lireDate(t) {
  const s = String(t || '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  return null;
}

const sans = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Transforme le texte d'un CSV en liste d'opérations { date, libelle, montant }. */
export function lireCSV(texte) {
  const lignes = texte.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  if (!lignes.length) throw new Error('Le fichier est vide.');
  const seps = [';', ',', '\t'];
  // Cherche la ligne d'en-tête dans les 15 premières lignes (certaines banques ajoutent un préambule).
  for (let h = 0; h < Math.min(15, lignes.length); h++) {
    for (const sep of seps) {
      const cols = decouper(lignes[h], sep).map(sans);
      if (cols.length < 3) continue;
      const iDate = cols.findIndex((c) => c.includes('date'));
      const iLib = cols.findIndex((c) => /libelle|description|intitule|operation|detail|label/.test(c) && !c.includes('date'));
      const iMont = cols.findIndex((c) => /^montant|montant\b|amount/.test(c));
      const iDeb = cols.findIndex((c) => /debit/.test(c));
      const iCre = cols.findIndex((c) => /credit/.test(c));
      if (iDate < 0 || iLib < 0 || (iMont < 0 && iDeb < 0)) continue;
      const ops = [];
      for (const l of lignes.slice(h + 1)) {
        const v = decouper(l, sep);
        const date = lireDate(v[iDate]);
        if (!date) continue;
        let montant;
        if (iMont >= 0) montant = lireMontant(v[iMont]);
        else {
          const d = lireMontant(v[iDeb]); const c = iCre >= 0 ? lireMontant(v[iCre]) : null;
          montant = (c ? Math.abs(c) : 0) - (d ? Math.abs(d) : 0);
        }
        if (montant == null || montant === 0) continue;
        ops.push({ date, libelle: String(v[iLib] || '').replace(/\s+/g, ' ').slice(0, 120), montant: Math.round(montant * 100) / 100 });
      }
      if (ops.length) return ops;
    }
  }
  throw new Error('Colonnes introuvables : il faut au moins une date, un libellé et un montant (ou débit/crédit).');
}

// Mots-clés courants -> catégorie générique. La catégorie est ensuite rapprochée des postes du budget.
export const REGLES_DEFAUT = [
  ['Électricité', ['electricite', 'edf', 'enercoop', 'ekwateur', 'mint energie', 'octopus']],
  ['Loyer', ['loyer', 'foncia', 'nexity', 'citya', 'agence immo', 'square habitat', 'orpi', 'century 21', 'laforet', 'appel loyer']],
  ['Courses', ['carrefour', 'leclerc', 'auchan', 'lidl', 'aldi', 'intermarche', 'monoprix', 'franprix', 'casino', 'super u', 'hyper u', 'systeme u', 'netto', 'picard', 'grand frais', 'biocoop', 'naturalia', 'cora', 'match ']],
  ['Essence', ['total access', 'station total', 'totalenergies station', 'relais total', 'esso', ' bp ', 'shell', 'avia', 'station', 'carburant', 'dyneff']],
  ['Gaz', ['engie', 'grdf', 'gaz']],
  ['Eau', ['eau de', 'veolia', ' saur', 'suez']],
  ['Téléphone', ['free mobile', 'sfr mobile', 'orange mobile', 'sosh', 'red by sfr', 'b&you', 'bouygues telecom · 06', 'bouygues telecom · 07']],
  ['Box internet', ['free', 'sfr', 'bouygues', 'orange', 'sosh', 'red by', 'b&you']],
  ['Assurances', ['assurance', 'maif', 'macif', 'matmut', 'axa', 'allianz', 'groupama', 'gmf', 'mma', 'direct assurance']],
  ['Salle de sport', ['basic fit', 'basic-fit', 'fitness', 'elancia', 'fitness park', 'keep cool', 'on air', 'neoness', 'l\'orange bleue']],
  ['Chats', ['veterinaire', 'veto', 'zooplus', 'animalis', 'truffaut', 'jardiland', 'maxi zoo']],
  ['Repas midi Flo', ['restaurant', 'brasserie', 'boulangerie', 'mcdo', 'burger', 'sushi', 'pizza', 'uber eats', 'deliveroo', 'quick']],
  ['Mutuelle', ['mutuelle', 'harmonie', 'mgen', 'alan']],
  ['Prêt voiture', ['pret auto', 'credit auto', 'echeance pret', 'cetelem', 'sofinco', 'cofidis']],
  ['Virements internes', ['vir sepa interne', 'virement interne', 'vers livret', 'vers ldds', 'vers pel', 'epargne']],
];

/** Rapproche une catégorie générique d'un poste du budget (ex. « Chats » -> « Chats (Willow 41 €, Ace 40 €) »). */
function versPoste(cat, postes) {
  const c = sans(cat);
  return postes.find((p) => sans(p) === c) || postes.find((p) => sans(p).includes(c) || c.includes(sans(p))) || cat;
}

/**
 * Catégorie d'une opération : règles de l'utilisateur d'abord (mot-clé -> poste), puis règles par défaut.
 * Crédits : « Revenus ». Rien trouvé : « Autres dépenses ».
 */
export function categoriser(op, postes, reglesPerso = {}) {
  const lib = ' ' + sans(op.libelle) + ' ';
  for (const [mot, cat] of Object.entries(reglesPerso).sort((a, b) => b[0].length - a[0].length)) {
    if (mot && lib.includes(sans(mot))) return cat;
  }
  if (op.montant > 0) return 'Revenus';
  for (const [cat, mots] of REGLES_DEFAUT) {
    if (mots.some((m) => lib.includes(m))) return versPoste(cat, postes);
  }
  return 'Autres dépenses';
}

/** Réel contre prévu pour un mois : dépenses par catégorie comparées aux postes du budget. */
/** Virement du compte commun vers le compte perso de Flo ou Laura (remboursement d'achats faits pour le foyer). */
export const REMB = 'Remboursements';

export function reelContrePrevu(ops, depenses) {
  const reel = {};
  for (const o of ops) {
    // Remboursement reçu du compte commun : il vient en moins des dépenses.
    if (o.montant > 0 && o.categorie === REMB) { reel[REMB] = (reel[REMB] || 0) - o.montant; continue; }
    if (o.montant >= 0 || o.categorie === 'Virements internes') continue;
    reel[o.categorie] = (reel[o.categorie] || 0) - o.montant;
  }
  const prevu = {};
  for (const d of depenses) prevu[d.label] = (prevu[d.label] || 0) + (Number(d.amount) || 0);
  const cats = [...new Set([...Object.keys(prevu), ...Object.keys(reel)])];
  return cats.map((c) => ({ categorie: c, prevu: prevu[c] ?? null, reel: reel[c] || 0, depasse: prevu[c] != null && (reel[c] || 0) > prevu[c] }))
    .filter((x) => Math.abs(x.reel) > 0.005 || (x.prevu ?? 0) > 0)
    .sort((a, b) => b.reel - a.reel);
}

/** Mot-clé à retenir pour un libellé : les premiers mots, sans dates ni numéros. */
export function motCle(libelle) {
  const mots = sans(libelle).replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/)
    .filter((m) => m.length > 1 && !/\d/.test(m) && !['cb', 'carte', 'prlv', 'sepa', 'vir', 'paiement', 'par', 'du', 'le', 'la', 'de', 'des', 'fac', 'achat'].includes(m));
  return mots.slice(0, 2).join(' ');
}

/** Ajoute des opérations à celles déjà stockées, sans doublon (même date, libellé et montant). */
export function fusionner(anciennes = [], nouvelles = []) {
  const cle = (o) => `${o.d}|${o.l}|${o.m}`;
  const vu = new Set(anciennes.map(cle));
  const out = [...anciennes];
  for (const o of nouvelles) { if (!vu.has(cle(o))) { vu.add(cle(o)); out.push(o); } }
  return out.sort((a, b) => a.d.localeCompare(b.d));
}

/** Toutes les opérations d'un mois (tous comptes ou un seul), au format de categoriser/reelContrePrevu. */
export function opsDuMois(releves, mois, compte = 'tout') {
  return Object.entries(releves || {})
    .filter(([k]) => k.startsWith(mois + '_') && (compte === 'tout' || k.endsWith('_' + compte)))
    .flatMap(([k, r]) => (r.ops || []).map((o, i) => ({ cle: k, i, date: o.d, libelle: o.l, montant: o.m, categorie: o.c, ...(o.ap ? { ap: 1 } : {}) })));
}

/** Mois présents dans les relevés, du plus récent au plus ancien. */
export const moisReleves = (releves) => [...new Set(Object.keys(releves || {}).map((k) => k.slice(0, 7)))].sort().reverse();

/** Dépenses réelles d'un mois (hors virements internes). */
export function depenseReelle(releves, mois) {
  return opsDuMois(releves, mois).reduce((s, o) => (o.montant < 0 && o.categorie !== 'Virements internes' ? s - o.montant
    : o.montant > 0 && o.categorie === REMB ? s - o.montant : s), 0);
}

/** Clés de relevés trop anciennes (plus de `garder` mois avant le plus récent). */
export function aPurger(releves, garder = 13) {
  const mois = moisReleves(releves);
  if (mois.length <= garder) return [];
  const limite = mois[garder - 1];
  return Object.keys(releves).filter((k) => k.slice(0, 7) < limite);
}

/**
 * Abonnements et prélèvements réguliers : un même libellé débité une fois par mois,
 * pour un montant proche, sur au moins `moisMin` mois de relevés.
 */
export function abonnements(releves, { moisMin = 2, ecartMax = 0.25 } = {}) {
  const groupes = {};
  const tousMois = new Set();
  for (const [k, r] of Object.entries(releves || {})) {
    const mois = k.slice(0, 7);
    tousMois.add(mois);
    for (const o of r.ops || []) {
      if (!(o.m < 0) || o.c === 'Virements internes' || o.c === REMB) continue;
      const cle = motCle(o.l);
      if (!cle) continue;
      (groupes[cle] ||= []).push({ mois, montant: -o.m, date: o.d, libelle: o.l, categorie: o.c });
    }
  }
  const dernierMois = [...tousMois].sort().pop();
  const out = [];
  for (const [cle, ops] of Object.entries(groupes)) {
    const parMois = {};
    for (const o of ops) (parMois[o.mois] ||= []).push(o);
    const mois = Object.keys(parMois).sort();
    if (mois.length < moisMin) continue;
    if (ops.length / mois.length > 1.5) continue; // plusieurs fois par mois : courses, essence…
    const montants = mois.map((m) => parMois[m].reduce((t, o) => t + o.montant, 0));
    const moyenne = montants.reduce((t, x) => t + x, 0) / montants.length;
    if (moyenne <= 0 || montants.some((x) => Math.abs(x - moyenne) / moyenne > ecartMax)) continue;
    const dernier = ops.reduce((a, o) => (o.date > a.date ? o : a));
    out.push({
      cle, libelle: dernier.libelle, categorie: dernier.categorie, montant: Math.round(moyenne * 100) / 100,
      parAn: Math.round(moyenne * 12), mois: mois.length, dernierLe: dernier.date, actif: mois[mois.length - 1] === dernierMois,
    });
  }
  return out.sort((a, b) => b.actif - a.actif || b.montant - a.montant);
}

const jours = (d) => Date.parse(d) / 864e5;

/**
 * Classe les virements d'un relevé qui vient d'être lu, en les rapprochant des autres comptes déjà importés.
 * - commun -> perso (remboursement d'un achat fait pour le foyer) : « Remboursements » des deux côtés ;
 *   la dépense compte pour le commun, et vient en moins des dépenses perso de la personne remboursée.
 * - les autres virements entre vos comptes : « Virements internes » (ni dépense ni revenu).
 * Sans le relevé de l'autre compte, un virement émis par le compte commun est compté comme remboursement.
 * Renvoie la catégorie à forcer pour chaque opération (par index) et les corrections à faire sur les autres comptes.
 */
export function classerVirements(ops, compte, releves) {
  const forcer = new Map();
  const corrections = {};
  const autres = Object.entries(releves || {}).filter(([k]) => !k.endsWith('_' + compte));
  ops.forEach((o, i) => {
    for (const [k, r] of autres) {
      const j = (r.ops || []).findIndex((a) => Math.abs(a.m + o.montant) < 0.005 && Math.abs(jours(a.d) - jours(o.date)) <= 3);
      if (j < 0) continue;
      const autre = k.slice(8);
      const remb = (compte === 'commun' && o.montant < 0 && autre !== 'commun') || (compte !== 'commun' && o.montant > 0 && autre === 'commun');
      const cat = remb ? REMB : 'Virements internes';
      forcer.set(i, cat);
      if (r.ops[j].c !== cat) (corrections[k] ||= new Map()).set(j, cat);
      return;
    }
    if (compte === 'commun' && o.montant < 0 && /^\s*(vir|virement)\b/i.test(o.libelle) && !/loyer|epargne|livret|ldds|pel\b/i.test(sans(o.libelle))) forcer.set(i, REMB);
  });
  return { forcer, corrections };
}

/** Montant envoyé par le raccourci Apple Pay (« 12,50 € », « €12.50 », « 1 234,5 »…) en nombre positif. */
export function lireMontantAP(v) {
  let t = String(v ?? '').replace(/[\s\u00a0\u202f€$£]|EUR/gi, '');
  if (t.includes(',') && t.includes('.')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else t = t.replace(',', '.');
  const n = Math.abs(Number(t.replace(/[^0-9.-]/g, '')));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

/**
 * Achats Apple Pay reçus de l'iPhone -> opérations du compte perso de la personne (marquées ap).
 * `docs` : [{ qui, montant, marchand, date }]. Renvoie { cle de relevé: ops à ajouter }.
 */
export function achatsApplePay(docs, categoriserFn, aujourdhui = new Date().toISOString().slice(0, 10)) {
  const out = {};
  for (const x of docs) {
    const montant = lireMontantAP(x.montant);
    if (!montant || !['flo', 'laura'].includes(x.qui)) continue;
    const d = /^\d{4}-\d{2}-\d{2}/.test(String(x.date)) ? String(x.date).slice(0, 10) : aujourdhui;
    const l = String(x.marchand || 'Achat Apple Pay').slice(0, 120);
    const op = { d, l, m: -montant };
    (out[`${d.slice(0, 7)}_${x.qui}`] ||= []).push({ ...op, c: categoriserFn({ libelle: l, montant: -montant }), ap: 1 });
  }
  return out;
}

/**
 * Au moment d'importer le relevé d'un compte perso : repère les achats Apple Pay déjà reçus
 * (même montant, à 5 jours près). La ligne du relevé prend la catégorie de l'achat, qui est retiré pour ne pas compter deux fois.
 */
export function rapprocherApplePay(ops, compte, releves) {
  const pris = new Set();
  const retirer = {};
  const categories = new Map();
  if (compte === 'commun') return { categories, retirer };
  const candidats = Object.entries(releves || {}).filter(([k]) => k.endsWith('_' + compte))
    .flatMap(([k, r]) => (r.ops || []).map((o, j) => ({ k, j, o })).filter((x) => x.o.ap));
  ops.forEach((o, i) => {
    if (o.montant >= 0) return;
    const c = candidats.find((x) => !pris.has(x.k + '|' + x.j) && Math.abs(x.o.m - o.montant) < 0.005 && Math.abs(jours(x.o.d) - jours(o.date)) <= 5);
    if (!c) return;
    pris.add(c.k + '|' + c.j);
    (retirer[c.k] ||= new Set()).add(c.j);
    categories.set(i, c.o.c);
  });
  return { categories, retirer };
}
