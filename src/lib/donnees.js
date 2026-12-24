// Conversion entre le format de l'appli (listes) et le format stocké dans Firestore
// (dictionnaires par identifiant, pour que deux personnes puissent modifier des lignes différentes en même temps).

export const LISTES = ['expenses', 'savings', 'projects', 'objectifs'];
export const REGLAGES_DEFAUT = {
  salaryFlo: 0, salaryLaura: 0, housePrice: 500000, houseYear: new Date().getFullYear() + 4,
  loanRate: 3.9, loanYears: 25, insuranceRate: 0.3, notaryPct: 7.5, downPct: 10, inflation: 2.9,
  lauraMode: 0, lauraRecettes: 0, lauraCharges: 0, lauraNonConv: 0, lauraDepassements: 0, pacs: 0, enfants: 0, floCadre: 1,
};

export const nouvelId = () => 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/** Firestore -> appli */
export function versAppli(doc) {
  const out = { exampleSavings: Boolean(doc.exampleSavings), settings: { ...REGLAGES_DEFAUT, ...(doc.settings || {}) } };
  for (const cle of LISTES) {
    out[cle] = Object.entries(doc[cle] || {})
      .map(([id, v]) => ({ ...v, id }))
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }
  out.regles = Object.values(doc.regles || {}).filter((r) => r && r.mot && r.cat);
  out.releves = doc.releves || {};
  out.profils = doc.profils || {};
  out.appareils = doc.notifs?.appareils || {};
  out.themes = doc.themes || {};
  out.vues = doc.vues || {};
  out.affichage = doc.affichage || {};
  out.widget = doc.widget || {};
  out.pea = { achats: doc.pea?.achats || {}, cours: doc.pea?.cours || {}, majLe: doc.pea?.majLe || null };
  return out;
}

/** appli (ou fichier importé) -> Firestore */
export function versStockage(d) {
  const out = { exampleSavings: Boolean(d.exampleSavings), settings: { ...REGLAGES_DEFAUT, ...(d.settings || {}) } };
  for (const cle of LISTES) {
    out[cle] = {};
    (d[cle] || []).forEach((x, i) => {
      const { id, ...reste } = x;
      out[cle][id && /^[A-Za-z0-9_-]{1,40}$/.test(id) ? id : nouvelId()] = { ...reste, order: i };
    });
  }
  out.regles = Object.fromEntries((d.regles || []).map((r) => [cleRegle(r.mot), { mot: r.mot, cat: r.cat }]));
  out.releves = d.releves || {};
  if (d.pea) out.pea = { achats: d.pea.achats || {}, cours: d.pea.cours || {} };
  if (d.profils) out.profils = d.profils;
  return out;
}

/** Réglages propres aux comptes et appareils : une restauration ne doit pas les effacer. */
export const reglagesGardes = (doc) => Object.fromEntries(['notifs', 'themes', 'vues', 'affichage', 'widget'].filter((k) => doc?.[k]).map((k) => [k, doc[k]]));

/** Clé de stockage d'une règle de classement (mot-clé -> poste). */
export const cleRegle = (mot) => 'r' + Array.from(String(mot).toLowerCase()).reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);

/** Clé d'un relevé : un mois pour un compte. */
export const cleReleve = (mois, compte) => `${mois}_${compte}`;

/** Point de départ vide, quand aucun fichier n'est importé. */
export function foyerVide() {
  return {
    exampleSavings: false,
    settings: { ...REGLAGES_DEFAUT },
    expenses: [
      { label: 'Loyer', amount: 0, owner: 'commun' },
      { label: 'Courses', amount: 0, owner: 'commun' },
    ],
    savings: [{ label: 'Livret A', owner: 'commun', balance: 0, rate: 1.7, monthly: 0 }],
    projects: [],
  };
}

/** Vérifie et nettoie un fichier importé. */
export function lireFichier(texte) {
  const d = JSON.parse(texte);
  if (!d || typeof d !== 'object' || !Array.isArray(d.expenses)) throw new Error('Ce fichier ne ressemble pas à une sauvegarde du budget.');
  const owner = (o) => (['commun', 'flo', 'laura'].includes(o) ? o : 'commun');
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const str = (v) => String(v ?? '').slice(0, 120);
  // Identifiants gardés : un objectif peut suivre un placement précis.
  const idDe = (x) => (/^[A-Za-z0-9_-]{1,40}$/.test(x.id || '') ? { id: x.id } : {});
  return {
    exampleSavings: Boolean(d.exampleSavings),
    settings: Object.fromEntries(Object.keys(REGLAGES_DEFAUT).map((k) => [k, num(d.settings?.[k] ?? REGLAGES_DEFAUT[k])])),
    expenses: d.expenses.slice(0, 300).map((x) => ({ ...idDe(x), label: str(x.label), amount: num(x.amount), owner: owner(x.owner) })),
    savings: (d.savings || []).slice(0, 300).map((x) => ({ ...idDe(x), label: str(x.label), owner: owner(x.owner), balance: num(x.balance), rate: num(x.rate), monthly: num(x.monthly), ...(TYPES_OK.includes(x.type) ? { type: x.type } : {}) })),
    projects: (d.projects || []).slice(0, 300).map((x) => ({ ...idDe(x), label: str(x.label), cost: num(x.cost), year: Math.round(num(x.year)), ...(x.month >= 1 && x.month <= 12 ? { month: Math.round(num(x.month)) } : {}) })),
    objectifs: (Array.isArray(d.objectifs) ? d.objectifs : []).slice(0, 100).map((x) => ({
      ...idDe(x), label: str(x.label), cible: num(x.cible), deja: num(x.deja), mensuel: x.mensuel === '' || x.mensuel == null ? '' : num(x.mensuel),
      ...(/^[A-Za-z0-9_-]{1,40}$/.test(x.placement || '') ? { placement: x.placement } : {}),
      ...(/^\d{4}-\d{2}$/.test(x.echeance || '') ? { echeance: x.echeance } : {}),
    })),
    regles: (Array.isArray(d.regles) ? d.regles : []).slice(0, 500).filter((r) => r && r.mot && r.cat).map((r) => ({ mot: str(r.mot), cat: str(r.cat) })),
    releves: lireReleves(d.releves),
    pea: lirePEA(d.pea),
    profils: Object.fromEntries(Object.entries(d.profils && typeof d.profils === 'object' ? d.profils : {})
      .filter(([k, v]) => /^[A-Za-z0-9]{1,128}$/.test(k) && (v === 'flo' || v === 'laura')).slice(0, 10)),
  };
}

const TYPES_OK = ['livretA', 'ldds', 'lep', 'pel', 'cel', 'pea', 'av', 'cto', 'autre'];

function lireReleves(r) {
  const out = {};
  if (!r || typeof r !== 'object') return out;
  for (const [k, v] of Object.entries(r).slice(0, 60)) {
    if (!/^\d{4}-\d{2}_(commun|flo|laura)$/.test(k) || !Array.isArray(v?.ops)) continue;
    out[k] = {
      mois: k.slice(0, 7), compte: k.slice(8),
      ops: v.ops.slice(0, 1000).map((o) => ({ d: String(o.d || '').slice(0, 10), l: String(o.l ?? '').slice(0, 120), m: Number(o.m) || 0, c: String(o.c ?? '').slice(0, 120), ...(o.ap ? { ap: 1 } : {}) })),
    };
  }
  return out;
}

function lirePEA(p) {
  const achats = {};
  for (const [k, a] of Object.entries(p?.achats || {}).slice(0, 2000)) {
    if (!/^[A-Za-z0-9]{1,30}$/.test(k) || !a) continue;
    achats[k] = {
      date: String(a.date || '').slice(0, 10), nom: String(a.nom ?? '').slice(0, 120), montant: Number(a.montant) || 0,
      ticker: String(a.ticker ?? '').slice(0, 20),
      ...(a.proprio === 'laura' ? { proprio: 'laura' } : {}),
      ...(a.quantite != null && a.quantite !== '' ? { quantite: Number(a.quantite) || 0 } : {}),
      ...(Number.isFinite(a.quantiteEstimee) ? { quantiteEstimee: a.quantiteEstimee } : {}),
    };
  }
  return { achats, cours: {} };
}
