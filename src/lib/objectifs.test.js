import { describe, it, expect } from 'vitest';
import { moisPourAtteindre, versementPour, etatObjectif, ajouterMois, bilanAnnee, postesA80 } from './objectifs.js';

describe('objectifs d\'épargne', () => {
  it('compte les mois sans intérêts', () => {
    expect(moisPourAtteindre(1000, 100, 0, 2000)).toBe(10);
    expect(moisPourAtteindre(3000, 100, 0, 2000)).toBe(0);
    expect(moisPourAtteindre(0, 0, 0.03, 2000)).toBe(null);
  });
  it('les intérêts font arriver plus tôt', () => {
    expect(moisPourAtteindre(10000, 200, 0.05, 20000)).toBeLessThan(50);
  });
  it('versement nécessaire pour une échéance', () => {
    expect(versementPour(1000, 2200, 0, 12)).toBeCloseTo(100, 6);
    expect(versementPour(5000, 2000, 0, 12)).toBe(0);
  });
  it('date d\'arrivée et échéance', () => {
    const x = etatObjectif({ cible: 2200, deja: 1000, mensuel: 100, echeance: '2027-06' }, [], '2026-12');
    expect(x.mois).toBe(12);
    expect(x.arrivee).toBe('2027-12');
    expect(x.aTemps).toBe(false);
    expect(x.besoin).toBeCloseTo(200, 6);
    expect(Math.round(x.pct)).toBe(45);
  });
  it('lié à un placement : reprend solde et versement', () => {
    const savings = [{ id: 'p1', balance: 500, monthly: 50, rate: 0 }];
    const x = etatObjectif({ cible: 1000, placement: 'p1', mensuel: '' }, savings, '2026-12');
    expect(x.deja).toBe(500);
    expect(x.mois).toBe(10);
    expect(x.arrivee).toBe('2027-10');
  });
  it('ajoute des mois en changeant d\'année', () => {
    expect(ajouterMois('2026-12', 3)).toBe('2027-03');
    expect(ajouterMois('2026-01', 27)).toBe('2028-04');
  });
});

const op = (d, l, m, c) => ({ d, l, m, c });
describe('bilan de l\'année', () => {
  const releves = {};
  ['01', '02', '03', '04', '05', '06'].forEach((mm, i) => {
    releves[`2026-${mm}_commun`] = { ops: [op(`2026-${mm}-05`, 'LOYER', -800, 'Loyer'), op(`2026-${mm}-10`, 'CARREFOUR', -(250 + i * 30), 'Courses')] };
  });
  const depenses = [{ label: 'Loyer', amount: 800 }, { label: 'Courses', amount: 300 }];
  const bl = bilanAnnee({ releves, moisClotures: [{ month: '2026-01', epargne: 10000, versFlo: 200, versLaura: 400 }], annee: 2026, depenses, epargneActuelle: 14000, versCourant: { flo: 300, laura: 500 }, moisActuel: '2026-06' });
  it('total et répartition par poste', () => {
    expect(bl.moisCouverts.length).toBe(6);
    expect(bl.categories[0].categorie).toBe('Loyer');
    expect(bl.total).toBeCloseTo(4800 + 250 * 6 + 30 * 15, 6);
  });
  it('repère les hausses et les dépassements', () => {
    expect(bl.hausses[0].categorie).toBe('Courses');
    expect(bl.hausses[0].ecart).toBeCloseTo(90, 6);
    expect(bl.depassements[0].categorie).toBe('Courses');
  });
  it('épargne de chacun et évolution', () => {
    expect(bl.verse.flo).toBe(200 + 300 * 5);
    expect(bl.verse.laura).toBe(400 + 500 * 5);
    expect(bl.evolution.gain).toBe(4000);
  });
});

describe('alerte à 80 %', () => {
  const depenses = [{ label: 'Courses', amount: 300 }, { label: 'Loyer', amount: 800 }];
  it('alerte sur un poste payé en plusieurs fois, pas sur le loyer', () => {
    const ops = [
      { montant: -800, categorie: 'Loyer' },
      { montant: -150, categorie: 'Courses' }, { montant: -100, categorie: 'Courses' },
    ];
    const l = postesA80(ops, depenses);
    expect(l.map((x) => x.categorie)).toEqual(['Courses']);
    expect(Math.round(l[0].pct * 100)).toBe(83);
  });
  it('rien sous 80 %', () => {
    expect(postesA80([{ montant: -100, categorie: 'Courses' }, { montant: -50, categorie: 'Courses' }], depenses)).toEqual([]);
  });
});

describe('notification à 80 % en cours de mois', () => {
  it('compte les achats Apple Pay pas encore rangés et ne prévient qu\'une fois', async () => {
    const { aEnvoyer } = await import('../../scripts/notifications.mjs');
    const principal = {
      expenses: { a: { label: 'Courses', amount: 300, owner: 'commun' } },
      releves: { '2026-12_flo': { ops: [{ d: '2026-12-03', l: 'CARREFOUR', m: -150, c: 'Courses' }] } },
    };
    const applepay = [{ qui: 'flo', montant: '95,40 €', marchand: 'Lidl', date: '2026-12-14' }];
    const l = aEnvoyer(principal, [{ month: '2026-11' }], new Date('2026-12-15T08:00:00Z'), applepay);
    const n = l.find((x) => x.tag === 'seuil80');
    expect(n.title).toBe('Courses : 82 % du budget');
    expect(n.body).toContain('il reste 16 jours');
    const deja = { ...principal, notifs: { envoyees: { 'seuil80-2026-12-Courses': 'x' } } };
    expect(aEnvoyer(deja, [{ month: '2026-11' }], new Date('2026-12-15T08:00:00Z'), applepay).find((x) => x.tag === 'seuil80')).toBeUndefined();
  });
  it('bilan de l\'année proposé fin décembre', async () => {
    const { aEnvoyer } = await import('../../scripts/notifications.mjs');
    const l = aEnvoyer({}, [{ month: '2026-11' }], new Date('2026-12-29T08:00:00Z'));
    expect(l.find((x) => x.tag === 'bilan')).toMatchObject({ cle: 'bilan-2026', url: './?bilan' });
  });
});

describe('widget iPhone', () => {
  it('résumé sans libellés et script avec la clé', async () => {
    const { resumeWidget, scriptWidget, nouvelleCle } = await import('./widget.js');
    const r = resumeWidget({ b: { resteFlo: 812.4, resteLaura: 2100, total: 1400 }, s: { salaryFlo: 1915, salaryLaura: 5000 }, e: { total: 32000 }, releves: { '2026-12_flo': { ops: [{ d: '2026-12-02', l: 'LIDL', m: -50, c: 'Courses' }] } }, depenses: [], mois: '2026-12' });
    expect(r).toMatchObject({ resteFlo: 812, resteLaura: 2100, depenseMois: 50, prevuMois: 1400 });
    expect(JSON.stringify(r)).not.toContain('LIDL');
    const cle = nouvelleCle();
    expect(cle).toMatch(/^[A-Za-z0-9]{32}$/);
    const sc = scriptWidget(cle);
    expect(sc).toContain(`/widget/${cle}?key=`);
    expect(() => new Function('config', 'Script', 'ListWidget', sc.replace(/await /g, ''))).not.toThrow();
  });
});
