import { describe, it, expect } from 'vitest';
import { ratioFlo, budget, maison, objectifApport, projection, valeurFuture, epargne, mensualite, scenario } from './calculs.js';
import { versAppli, versStockage, lireFichier } from './donnees.js';

// Jeu de données fictif (aucun chiffre réel du foyer dans le code).
const d = {
  settings: { salaryFlo: 2000, salaryLaura: 6000, housePrice: 500000, houseYear: 2030, loanRate: 3.9, loanYears: 25, insuranceRate: 0.3, notaryPct: 7.5, downPct: 10 },
  expenses: [
    { label: 'Loyer', amount: 1200, owner: 'commun' }, { label: 'Courses', amount: 400, owner: 'commun' },
    { label: 'Essence', amount: 100, owner: 'flo' }, { label: 'Téléphone', amount: 20, owner: 'laura' },
  ],
};

describe('partage au prorata', () => {
  it('donne 25 % à Flo avec 2 000 € et 6 000 €', () => {
    expect(ratioFlo(2000, 6000)).toBe(0.25);
  });
  it('partage 50/50 sans revenus', () => {
    expect(ratioFlo(0, 0)).toBe(0.5);
  });
  it('partage les dépenses communes au prorata et les perso à 100 %', () => {
    const b = budget(d.settings, d.expenses, []);
    expect(b.communes).toBe(1600);
    expect(b.partFlo).toBe(400);
    expect(b.partLaura).toBe(1200);
    expect(b.resteFlo).toBe(2000 - 400 - 100);
    expect(b.resteLaura).toBe(6000 - 1200 - 20);
  });
  it('accepte des montants saisis en texte', () => {
    const b = budget({ salaryFlo: '1000', salaryLaura: '' }, [{ amount: '10', owner: 'commun' }], []);
    expect(b.partFlo).toBe(10);
  });
  it('déduit les versements d\'épargne du reste à vivre', () => {
    const b = budget(d.settings, d.expenses, [{ owner: 'commun', monthly: 100 }, { owner: 'flo', monthly: 50 }]);
    expect(b.versFlo).toBeCloseTo(50 + 100 * b.rf, 6);
    expect(b.versLaura).toBeCloseTo(100 * (1 - b.rf), 6);
  });
});

describe('crédit maison', () => {
  const m = maison(d.settings, 8000);
  it('apport = notaire + 10 %', () => expect(m.apport).toBe(87500));
  it('mensualité assurance comprise ≈ 2 463 €', () => expect(Math.round(m.mensualite)).toBe(2463));
  it('coût du crédit ≈ 288 900 €', () => expect(Math.round(m.coutCredit / 100) * 100).toBe(288900));
  it('endettement = mensualité / revenus', () => expect(m.endettement).toBeCloseTo(m.mensualite / 8000, 9));
  it('le prix max donne bien 35 % d\'endettement', () => {
    const m2 = maison({ ...d.settings, housePrice: m.prixMax }, 8000);
    expect(m2.endettement).toBeCloseTo(0.35, 6);
  });
  it('taux zéro : capital / nombre de mois', () => expect(mensualite(1200, 0, 1)).toBe(100));
});

describe('objectif et projection', () => {
  it('atteint exactement l\'apport en versant le besoin calculé', () => {
    const o = objectifApport({ apport: 87500, epargneTotale: 27000, tauxMoyen: 0.02, projets: [{ cost: 4000, year: 2027 }], anneeCible: 2030, anneeActuelle: 2026 });
    expect(o.dispo).toBe(23000);
    expect(valeurFuture(o.dispo, o.besoin, 0.02, o.mois)).toBeCloseTo(87500, 4);
  });
  it('besoin nul si l\'apport est déjà là', () => {
    const o = objectifApport({ apport: 1000, epargneTotale: 5000, tauxMoyen: 0.02, projets: [], anneeCible: 2030, anneeActuelle: 2026 });
    expect(o.besoin).toBe(0);
    expect(o.pct).toBe(100);
  });
  it('retire les projets et l\'apport l\'année prévue', () => {
    const p = projection({ epargneTotale: 10000, mensuel: 0, taux: 0, projets: [{ label: 'Voyage', cost: 4000, year: 2027 }], anneeActuelle: 2026, maisonAnnee: 2028, apport: 5000 });
    expect(p.map((x) => x.solde)).toEqual([10000, 6000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000]);
    expect(p[2].evenements).toEqual(['Maison']);
  });
  it('rendement moyen pondéré par les soldes', () => {
    const e = epargne([{ balance: 1000, rate: 2, monthly: 0, owner: 'flo' }, { balance: 3000, rate: 4, monthly: 10, owner: 'laura' }]);
    expect(e.taux).toBeCloseTo(0.035, 6);
    expect(e.parProprio.laura.mensuel).toBe(10);
  });
});

describe('stockage', () => {
  it('aller-retour Firestore conserve l\'ordre et les valeurs', () => {
    const app = versAppli(versStockage({ settings: d.settings, expenses: d.expenses, savings: [], projects: [] }));
    expect(app.expenses.map((x) => x.label)).toEqual(['Loyer', 'Courses', 'Essence', 'Téléphone']);
    expect(app.settings.salaryLaura).toBe(6000);
  });
  it('nettoie un fichier importé', () => {
    const f = lireFichier(JSON.stringify({ expenses: [{ label: 'x'.repeat(300), amount: 'abc', owner: 'pirate' }] }));
    expect(f.expenses[0]).toEqual({ label: 'x'.repeat(120), amount: 0, owner: 'commun' });
  });
  it('refuse un fichier qui n\'est pas une sauvegarde', () => {
    expect(() => lireFichier('{"a":1}')).toThrow();
  });
});

describe('scenario', () => {
  const base = {
    settings: { salaryFlo: 2000, salaryLaura: 3000, housePrice: 300000, houseYear: 2030, loanRate: 4, loanYears: 25, insuranceRate: 0.3, notaryPct: 7.5, downPct: 10 },
    expenses: [{ label: 'Loyer', amount: 1000, owner: 'commun' }], savings: [], projects: [],
    epargneTotale: 10000, tauxNet: 0.02, anneeActuelle: 2026, moisActuel: 12,
  };
  it('sans hypothèse, avant = après', () => {
    const r = scenario(base, {});
    expect(r.apres.b.resteFlo).toBeCloseTo(r.avant.b.resteFlo);
    expect(r.apres.o.besoin).toBeCloseTo(r.avant.o.besoin);
  });
  it('une hausse de salaire baisse le taux d\'endettement', () => {
    const r = scenario(base, { hausseFlo: 500 });
    expect(r.apres.m.endettement).toBeLessThan(r.avant.m.endettement);
    expect(r.apres.b.resteFlo).toBeGreaterThan(r.avant.b.resteFlo);
  });
  it('un enfant réduit le reste à vivre de 600 € au total', () => {
    const r = scenario(base, { enfant: true, coutEnfant: 600 });
    expect(r.avant.b.resteFlo + r.avant.b.resteLaura - r.apres.b.resteFlo - r.apres.b.resteLaura).toBeCloseTo(600);
  });
  it('une voiture avant la maison augmente l\'effort pour l\'apport', () => {
    const r = scenario(base, { voiture: true, prixVoiture: 8000, anneeVoiture: 2027 });
    expect(r.apres.o.besoin).toBeGreaterThan(r.avant.o.besoin);
  });
});
