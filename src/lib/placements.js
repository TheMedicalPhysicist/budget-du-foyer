// Règles des placements en France (vérifiées en décembre 2026).
// Sources : service-public.gouv.fr, lafinancepourtous.com, selectra.info (flat tax 2026).
// fisc = part des intérêts prélevée (impôt + prélèvements sociaux). plafond en euros (versements), null = sans plafond.
export const TYPES = {
  livretA: { nom: 'Livret A', taux: 1.7, plafond: 22950, fisc: 0, note: 'Exonéré d\'impôt et de prélèvements sociaux.' },
  ldds: { nom: 'LDDS', taux: 1.7, plafond: 12000, fisc: 0, note: 'Exonéré d\'impôt et de prélèvements sociaux.' },
  lep: { nom: 'LEP', taux: 2.5, plafond: 10000, fisc: 0, note: 'Exonéré. Réservé aux revenus modestes.' },
  pel: { nom: 'PEL', taux: 2, plafond: 61200, fisc: 0.30, note: 'PEL ouvert depuis 2018 : flat tax de 30 % sur les intérêts.' },
  cel: { nom: 'CEL', taux: 1.25, plafond: 15300, fisc: 0.30, note: 'Flat tax de 30 % sur les intérêts.' },
  pea: { nom: 'PEA', taux: 5, plafond: 150000, fisc: 0.186, note: 'Après 5 ans : pas d\'impôt, 18,6 % de prélèvements sociaux. Rendement non garanti.' },
  av: { nom: 'Assurance-vie', taux: 2.5, plafond: null, fisc: 0.30, note: '30 % avant 8 ans, 24,7 % ensuite (avec un abattement annuel). Rendement indicatif.' },
  cto: { nom: 'Compte-titres', taux: 5, plafond: null, fisc: 0.314, note: 'Flat tax de 31,4 % en 2026. Rendement non garanti.' },
  autre: { nom: 'Autre', taux: 0, plafond: null, fisc: 0, note: '' },
};
export const INFLATION_DEFAUT = 2.9; // Insee, novembre 2026, sur un an

/** Devine le type d'après le nom saisi (pour les placements créés avant l'ajout du type). */
export function deviner(label = '') {
  const l = label.toLowerCase();
  if (l.includes('livret a')) return 'livretA';
  if (l.includes('ldds') || l.includes('développement durable')) return 'ldds';
  if (l.includes('lep')) return 'lep';
  if (l.includes('pel')) return 'pel';
  if (l.includes('cel')) return 'cel';
  if (l.includes('pea')) return 'pea';
  if (l.includes('assurance')) return 'av';
  if (l.includes('titre') || l.includes('cto')) return 'cto';
  return 'autre';
}

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Détail d'un placement : taux net, taux réel, plafond. */
export function analyser(s, inflation = INFLATION_DEFAUT) {
  const type = TYPES[s.type] ? s.type : deviner(s.label);
  const t = TYPES[type];
  const brut = num(s.rate) / 100;
  const net = brut * (1 - t.fisc);
  const reel = (1 + net) / (1 + num(inflation) / 100) - 1;
  const solde = num(s.balance), mensuel = num(s.monthly);
  let plafond = null;
  if (t.plafond) {
    const restant = Math.max(0, t.plafond - solde);
    plafond = {
      montant: t.plafond, pct: Math.min(100, (solde / t.plafond) * 100), restant,
      atteint: solde >= t.plafond,
      moisAvant: mensuel > 0 && restant > 0 ? Math.ceil(restant / mensuel) : null,
    };
  }
  return { type, nomType: t.nom, note: t.note, fisc: t.fisc, brut, net, reel, plafond };
}

/**
 * Progression de chaque objectif (projets + maison), financés dans l'ordre des années
 * avec l'épargne projetée. `proj` vient de projection().
 */
export function progressionObjectifs(proj, projets, maison) {
  const objectifs = [
    ...projets.map((p) => ({ label: p.label || 'Projet', cout: num(p.cost), annee: Math.round(num(p.year)), mois: num(p.month) >= 1 ? Math.round(num(p.month)) : null })),
    ...(maison ? [{ label: 'Apport maison', cout: num(maison.apport), annee: Math.round(num(maison.annee)), maison: true }] : []),
  ].filter((o) => o.cout > 0).sort((a, b) => a.annee - b.annee || (a.mois ?? 13) - (b.mois ?? 13));
  return objectifs.map((o) => {
    const an = proj.find((p) => p.annee === o.annee);
    if (!an) return { ...o, pct: null, manque: null, horsHorizon: true };
    // Épargne disponible juste avant les dépenses de l'année, moins les objectifs de la même année déjà servis.
    const memeAnnee = objectifs.filter((x) => x.annee === o.annee);
    const avant = memeAnnee.slice(0, memeAnnee.indexOf(o)).reduce((s, x) => s + x.cout, 0);
    const sortiesAnnee = memeAnnee.reduce((s, x) => s + x.cout, 0);
    const dispo = Math.max(0, an.solde + sortiesAnnee - avant);
    const finance = Math.min(o.cout, dispo);
    return { ...o, pct: (finance / o.cout) * 100, manque: o.cout - finance };
  });
}
