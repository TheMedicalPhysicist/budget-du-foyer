// Calculs purs du budget du foyer. Aucun accès réseau ici : tout est testé dans calculs.test.js.

export const n = (v) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};
const sum = (list, f) => list.reduce((s, i) => s + f(i), 0);

/** Part de Flo dans les revenus du foyer (0..1). 0,5 si aucun revenu. */
export function ratioFlo(salaryFlo, salaryLaura) {
  const f = Math.max(0, n(salaryFlo));
  const l = Math.max(0, n(salaryLaura));
  return f + l > 0 ? f / (f + l) : 0.5;
}

/** Part de Flo et de Laura pour une ligne (dépense ou versement). */
export function partage(amount, owner, rf) {
  const a = n(amount);
  if (owner === 'flo') return { flo: a, laura: 0 };
  if (owner === 'laura') return { flo: 0, laura: a };
  return { flo: a * rf, laura: a * (1 - rf) };
}

export function budget(settings, expenses, savings) {
  const flo = n(settings.salaryFlo);
  const laura = n(settings.salaryLaura);
  const rf = ratioFlo(flo, laura);
  const by = (o) => expenses.filter((e) => e.owner === o);
  const communes = sum(by('commun'), (e) => n(e.amount));
  const persoFlo = sum(by('flo'), (e) => n(e.amount));
  const persoLaura = sum(by('laura'), (e) => n(e.amount));
  const partFlo = communes * rf;
  const partLaura = communes - partFlo;
  const versFlo = sum(savings, (s) => partage(s.monthly, s.owner, rf).flo);
  const versLaura = sum(savings, (s) => partage(s.monthly, s.owner, rf).laura);
  return {
    revenus: flo + laura, rf, communes, persoFlo, persoLaura, partFlo, partLaura,
    versFlo, versLaura, total: communes + persoFlo + persoLaura,
    resteFlo: flo - partFlo - persoFlo - versFlo,
    resteLaura: laura - partLaura - persoLaura - versLaura,
  };
}

/** Valeur future avec capitalisation mensuelle. rate en décimal annuel. */
export function valeurFuture(balance, monthly, rate, months) {
  const rm = n(rate) / 12;
  const b = n(balance), m = n(monthly);
  if (rm === 0) return b + m * months;
  const g = Math.pow(1 + rm, months);
  return b * g + (m * (g - 1)) / rm;
}

export function epargne(savings) {
  const total = sum(savings, (s) => n(s.balance));
  const mensuel = sum(savings, (s) => n(s.monthly));
  const taux = total > 0
    ? sum(savings, (s) => n(s.balance) * n(s.rate)) / total / 100
    : (savings.length ? sum(savings, (s) => n(s.rate)) / savings.length / 100 : 0);
  const parProprio = {};
  for (const o of ['flo', 'laura', 'commun']) {
    const l = savings.filter((s) => s.owner === o);
    parProprio[o] = { total: sum(l, (s) => n(s.balance)), mensuel: sum(l, (s) => n(s.monthly)) };
  }
  const dans5ans = sum(savings, (s) => valeurFuture(s.balance, s.monthly, n(s.rate) / 100, 60));
  return { total, mensuel, taux, interetsAn: total * taux, parProprio, dans5ans };
}

/** Mensualité hors assurance pour un prêt amortissable. */
export function mensualite(capital, tauxAnnuel, annees) {
  const N = Math.max(1, Math.round(n(annees) * 12));
  const rm = n(tauxAnnuel) / 12;
  if (rm === 0) return n(capital) / N;
  return (n(capital) * rm) / (1 - Math.pow(1 + rm, -N));
}

export function maison(s, revenus) {
  const prix = n(s.housePrice);
  const annees = Math.max(1, n(s.loanYears));
  const taux = n(s.loanRate) / 100;
  const ass = n(s.insuranceRate) / 100;
  const pctApport = n(s.downPct) / 100;
  const notaire = (prix * n(s.notaryPct)) / 100;
  const apportPrix = prix * pctApport;
  const apport = notaire + apportPrix;
  const emprunt = Math.max(0, prix - apportPrix);
  const N = annees * 12;
  const base = mensualite(emprunt, taux, annees);
  const assMois = (emprunt * ass) / 12;
  const mens = base + assMois;
  const interets = base * N - emprunt;
  const assTotal = assMois * N;
  const endettement = revenus > 0 ? mens / revenus : 0;
  const a = mensualite(1, taux, annees);
  const prixMax = pctApport < 1 ? (0.35 * revenus) / (a + ass / 12) / (1 - pctApport) : 0;
  return { prix, notaire, apportPrix, apport, emprunt, mensualite: mens, interets, assTotal,
    coutCredit: interets + assTotal, endettement, prixMax, trop: endettement > 0.35 };
}

/** Épargne mensuelle nécessaire pour atteindre l'apport à l'année visée. */
export function objectifApport({ apport, epargneTotale, tauxMoyen, projets, anneeCible, anneeActuelle, moisActuel = 12 }) {
  const mois = Math.max(1, (n(anneeCible) - anneeActuelle) * 12 + (12 - moisActuel));
  const avant = sum(projets.filter((p) => n(p.year) < n(anneeCible)), (p) => n(p.cost));
  const dispo = Math.max(0, n(epargneTotale) - avant);
  const rm = n(tauxMoyen) / 12;
  const g = Math.pow(1 + rm, mois);
  let besoin = rm === 0 ? (apport - dispo) / mois : ((apport - dispo * g) * rm) / (g - 1);
  besoin = Math.max(0, besoin);
  const pct = apport > 0 ? Math.min(100, (dispo / apport) * 100) : 100;
  return { mois, projetsAvant: avant, dispo, besoin, pct };
}

/** Projection de l'épargne année par année (année actuelle + 10 ans). */
export function projection({ epargneTotale, mensuel, taux, projets, anneeActuelle, maisonAnnee, apport, annees = 10 }) {
  const out = [];
  let solde = n(epargneTotale);
  for (let y = anneeActuelle; y <= anneeActuelle + annees; y++) {
    const evs = projets.filter((p) => n(p.year) === y);
    let sortie = sum(evs, (p) => n(p.cost));
    const noms = evs.map((p) => p.label);
    const sorties = evs.map((p) => ({ label: p.label, cout: n(p.cost), mois: n(p.month) || null }));
    if (n(maisonAnnee) === y) { sortie += n(apport); noms.push('Maison'); sorties.push({ label: 'Apport de la maison', cout: n(apport), mois: null }); }
    const debut = solde;
    let interets = 0, versements = 0;
    if (y > anneeActuelle) { interets = solde * n(taux); versements = 12 * n(mensuel); solde = solde + interets + versements; }
    solde -= sortie;
    out.push({ annee: y, solde, evenements: noms, debut, interets, versements, sorties });
  }
  return out;
}

export const euros = (v) => Math.round(n(v)).toLocaleString('fr-FR') + ' €';
export const pct = (v, d = 1) => (n(v) * 100).toFixed(d).replace('.', ',') + ' %';

/**
 * Simulateur « Et si… ? » : recalcule le budget, la maison et l'apport avec des hypothèses
 * (hausse de salaire, enfant, voiture), sans rien enregistrer.
 */
export function scenario({ settings, expenses, savings, projects, epargneTotale, tauxNet, anneeActuelle, moisActuel }, h = {}) {
  const calc = (s, dep, proj) => {
    const b = budget(s, dep, savings);
    const m = maison(s, b.revenus);
    const o = objectifApport({
      apport: m.apport, epargneTotale, tauxMoyen: tauxNet, projets: proj,
      anneeCible: s.houseYear, anneeActuelle, moisActuel,
    });
    return { b, m, o };
  };
  const s2 = { ...settings, salaryFlo: n(settings.salaryFlo) + n(h.hausseFlo), salaryLaura: n(settings.salaryLaura) + n(h.hausseLaura) };
  const dep2 = h.enfant ? [...expenses, { label: 'Enfant', amount: n(h.coutEnfant), owner: 'commun' }] : expenses;
  const proj2 = h.voiture ? [...projects, { label: 'Voiture', cost: n(h.prixVoiture), year: n(h.anneeVoiture) }] : projects;
  return { avant: calc(settings, expenses, projects), apres: calc(s2, dep2, proj2) };
}
