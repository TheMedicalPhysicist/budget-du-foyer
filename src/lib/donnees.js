// Conversion entre le format de l'appli (listes) et le format stocké dans Firestore
// (dictionnaires par identifiant, pour que deux personnes puissent modifier des lignes différentes en même temps).

export const LISTES = ['expenses', 'savings', 'projects'];
export const REGLAGES_DEFAUT = {
  salaryFlo: 0, salaryLaura: 0, housePrice: 500000, houseYear: new Date().getFullYear() + 4,
  loanRate: 3.9, loanYears: 25, insuranceRate: 0.3, notaryPct: 7.5, downPct: 10,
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
  return out;
}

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
  return {
    exampleSavings: Boolean(d.exampleSavings),
    settings: Object.fromEntries(Object.keys(REGLAGES_DEFAUT).map((k) => [k, num(d.settings?.[k] ?? REGLAGES_DEFAUT[k])])),
    expenses: d.expenses.slice(0, 300).map((x) => ({ label: str(x.label), amount: num(x.amount), owner: owner(x.owner) })),
    savings: (d.savings || []).slice(0, 300).map((x) => ({ label: str(x.label), owner: owner(x.owner), balance: num(x.balance), rate: num(x.rate), monthly: num(x.monthly) })),
    projects: (d.projects || []).slice(0, 300).map((x) => ({ label: str(x.label), cost: num(x.cost), year: Math.round(num(x.year)) })),
  };
}
