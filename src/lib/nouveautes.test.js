import { describe, it, expect } from 'vitest';
import { analyser, progressionObjectifs } from './placements.js';
import { lireCSV, lireMontant, lireDate, categoriser, reelContrePrevu } from './releves.js';
import { projection } from './calculs.js';

describe('placements', () => {
  it('Livret A : exonéré, rendement réel négatif avec 2,9 % d\'inflation', () => {
    const a = analyser({ label: 'Livret A', rate: 1.7, balance: 5000, monthly: 100 }, 2.9);
    expect(a.type).toBe('livretA');
    expect(a.net).toBeCloseTo(0.017, 9);
    expect(a.reel).toBeLessThan(0);
    expect(a.plafond.restant).toBe(17950);
    expect(a.plafond.moisAvant).toBe(180);
  });
  it('PEL : flat tax de 30 % sur les intérêts', () => {
    const a = analyser({ type: 'pel', rate: 2, balance: 0 }, 0);
    expect(a.net).toBeCloseTo(0.014, 9);
  });
  it('signale un plafond atteint', () => {
    expect(analyser({ type: 'ldds', rate: 1.7, balance: 12500 }).plafond.atteint).toBe(true);
  });
  it('finance les objectifs dans l\'ordre des années', () => {
    const projets = [{ label: 'Voyage', cost: 4000, year: 2027 }];
    const proj = projection({ epargneTotale: 10000, mensuel: 0, taux: 0, projets, anneeActuelle: 2026, maisonAnnee: 2028, apport: 10000 });
    const o = progressionObjectifs(proj, projets, { apport: 10000, annee: 2028 });
    expect(o[0]).toMatchObject({ label: 'Voyage', pct: 100, manque: 0 });
    expect(o[1]).toMatchObject({ label: 'Apport maison', pct: 60, manque: 4000 });
  });
});

describe('relevés bancaires', () => {
  it('lit les montants et les dates à la française', () => {
    expect(lireMontant('-1 234,56 €')).toBe(-1234.56);
    expect(lireMontant('1.234,50')).toBe(1234.5);
    expect(lireMontant('12.3')).toBe(12.3);
    expect(lireDate('05/12/2026')).toBe('2026-12-05');
    expect(lireDate('2026-12-05')).toBe('2026-12-05');
  });
  it('lit un CSV avec préambule et colonnes débit / crédit', () => {
    const csv = 'Compte courant;;;\n;;;\nDate;Libellé;Débit;Crédit\n01/12/2026;"CB CARREFOUR MARKET";45,20;\n02/12/2026;VIR SALAIRE;;1 915,00\n';
    expect(lireCSV(csv)).toEqual([
      { date: '2026-12-01', libelle: 'CB CARREFOUR MARKET', montant: -45.2 },
      { date: '2026-12-02', libelle: 'VIR SALAIRE', montant: 1915 },
    ]);
  });
  it('lit un CSV avec une colonne montant et des virgules', () => {
    const csv = 'date,description,amount\n2026-12-03,"TOTAL ENERGIES, PARIS",-60.5\n';
    expect(lireCSV(csv)[0]).toEqual({ date: '2026-12-03', libelle: 'TOTAL ENERGIES, PARIS', montant: -60.5 });
  });
  it('refuse un fichier sans colonnes reconnues', () => {
    expect(() => lireCSV('a;b;c\n1;2;3')).toThrow();
  });
  it('classe selon les règles perso, puis par défaut, et rapproche des postes', () => {
    const postes = ['Courses', 'Chats (Willow 41 €, Ace 40 €)'];
    expect(categoriser({ libelle: 'CB LECLERC 12/12', montant: -30 }, postes)).toBe('Courses');
    expect(categoriser({ libelle: 'ZOOPLUS', montant: -20 }, postes)).toBe('Chats (Willow 41 €, Ace 40 €)');
    expect(categoriser({ libelle: 'CB LECLERC', montant: -30 }, postes, { leclerc: 'Essence' })).toBe('Essence');
    expect(categoriser({ libelle: 'XYZ', montant: -5 }, postes)).toBe('Autres dépenses');
    expect(categoriser({ libelle: 'VIR SALAIRE', montant: 2000 }, postes)).toBe('Revenus');
  });
  it('compare le réel au prévu', () => {
    const r = reelContrePrevu([
      { montant: -350, categorie: 'Courses' }, { montant: 2000, categorie: 'Revenus' }, { montant: -100, categorie: 'Virements internes' },
    ], [{ label: 'Courses', amount: 320 }, { label: 'Loyer', amount: 846 }]);
    expect(r.find((x) => x.categorie === 'Courses')).toEqual({ categorie: 'Courses', prevu: 320, reel: 350, depasse: true });
    expect(r.find((x) => x.categorie === 'Loyer').reel).toBe(0);
  });
});

import { motCle, fusionner, opsDuMois, depenseReelle, aPurger } from './releves.js';
import { lireFichier, versAppli, versStockage, reglagesGardes } from './donnees.js';
describe('relevés stockés', () => {
  const rel = {
    '2026-11_commun': { ops: [{ d: '2026-11-03', l: 'CB CARREFOUR', m: -50, c: 'Courses' }, { d: '2026-11-04', l: 'VIR INTERNE', m: -500, c: 'Virements internes' }] },
    '2026-11_flo': { ops: [{ d: '2026-11-05', l: 'TOTAL', m: -40, c: 'Essence' }, { d: '2026-11-28', l: 'SALAIRE', m: 2000, c: 'Revenus' }] },
    '2025-01_flo': { ops: [] },
  };
  it('mot-clé sans date ni numéro', () => { expect(motCle('CB CARREFOUR MARKET 12/11 4598')).toBe('carrefour market'); });
  it('fusion sans doublon', () => {
    const a = [{ d: '2026-11-01', l: 'X', m: -1 }];
    expect(fusionner(a, [{ d: '2026-11-01', l: 'X', m: -1 }, { d: '2026-10-30', l: 'Y', m: -2 }]).map((o) => o.l)).toEqual(['Y', 'X']);
  });
  it('dépense réelle hors virements internes', () => {
    expect(opsDuMois(rel, '2026-11').length).toBe(4);
    expect(depenseReelle(rel, '2026-11')).toBe(90);
  });
  it('purge des vieux mois', () => { expect(aPurger(rel, 1)).toEqual(['2025-01_flo']); });
  it('aller-retour stockage avec règles et relevés', () => {
    const d = lireFichier(JSON.stringify({ expenses: [], savings: [{ label: 'PEL', type: 'pel', balance: 1 }], regles: [{ mot: 'carrefour', cat: 'Courses' }], releves: rel }));
    const app = versAppli(versStockage(d));
    expect(app.savings[0].type).toBe('pel');
    expect(app.regles).toEqual([{ mot: 'carrefour', cat: 'Courses' }]);
    expect(Object.keys(app.releves).length).toBe(3);
  });
});

import { lireAchatsPEA, estimerQuantite, portefeuille, tickerPour, estPEA, cleCours } from './pea.js';
describe('PEA', () => {
  const ops = [
    { date: '2026-11-06', libelle: 'Versement 72000000000', montant: 70 },
    { date: '2026-11-06', libelle: 'Achat Am.pea Msci World Ucits Etf', montant: -6.14 },
    { date: '2026-11-06', libelle: 'Achat Am.pea Msci World Ucits Etf', montant: -6.14 },
    { date: '2026-04-20', libelle: 'Achat Valneva Se', montant: -6.15 },
    { date: '2026-04-21', libelle: 'Virement Régularisation frais bourse Pea', montant: 0.96 },
  ];
  it('achats, symboles et frais remboursés', () => {
    const r = lireAchatsPEA(ops);
    expect(r.achats.length).toBe(3);
    expect(new Set(r.achats.map((a) => a.cle)).size).toBe(3);
    expect(r.achats[0].ticker).toBe('DCAM.PA');
    expect(r.achats[2].ticker).toBe('VLA.PA');
    expect(r.rembourse).toBe(0.96);
    expect(lireAchatsPEA(ops).achats.map((a) => a.cle)).toEqual(r.achats.map((a) => a.cle));
  });
  it('quantité estimée', () => {
    expect(estimerQuantite(6.14, 6.245)).toBe(1);
    expect(estimerQuantite(13.65, 4.105)).toBe(3);
    expect(estimerQuantite(6.15, 2.382)).toBe(2);
    expect(estimerQuantite(10, 0)).toBe(null);
  });
  it('portefeuille au cours actuel', () => {
    const achats = { a: { nom: 'X', ticker: 'DCAM.PA', montant: 6, quantiteEstimee: 1 }, b: { nom: 'X', ticker: 'DCAM.PA', montant: 6, quantite: 2 } };
    const [l] = portefeuille(achats, { [cleCours('DCAM.PA')]: { prix: 7, le: '2026-12-15' } });
    expect(l.quantite).toBe(3);
    expect(l.valeur).toBe(21);
    expect(l.plusValue).toBe(9);
  });
  it('détection', () => { expect(estPEA('Monsieur X - Compte Espèce Pea n° 1')).toBe(true); expect(tickerPour('Cellectis')).toBe('ALCLS.PA'); });
});

describe('sauvegarde mensuelle', () => {
  it('prépare un document daté, sans les cours ni la date Firestore', async () => {
    const { preparer } = await import('../../scripts/sauvegarde.mjs');
    const { id, doc } = preparer({ settings: { salaryFlo: 1 }, expenses: { e1: { label: 'Loyer', amount: 800, owner: 'commun', order: 0 } }, pea: { achats: { a1: { nom: 'X' } }, cours: { X: { prix: 2 } } }, updatedAt: { s: 1 } }, [{ month: '2026-11' }], new Date('2026-12-01T04:00:00Z'));
    expect(id).toBe('2026-12');
    const d = JSON.parse(doc.donnees);
    expect(d.settings.salaryFlo).toBe(1);
    expect(d.pea.cours).toBeUndefined();
    expect(d.updatedAt).toBeUndefined();
    expect(d.moisClotures).toHaveLength(1);
    const { lireFichier } = await import('./donnees.js');
    expect(lireFichier(doc.donnees).expenses[0].label).toBe('Loyer');
  });
});

describe('abonnements', () => {
  it('repère un prélèvement mensuel et ignore les courses', async () => {
    const { abonnements } = await import('./releves.js');
    const releves = {
      '2026-10_flo': { ops: [{ d: '2026-10-05', l: 'PRLV SEPA NETFLIX.COM', m: -13.49, c: 'Loisirs' }, { d: '2026-10-08', l: 'CB CARREFOUR MARKET', m: -45, c: 'Courses' }, { d: '2026-10-20', l: 'CB CARREFOUR MARKET', m: -60, c: 'Courses' }] },
      '2026-11_flo': { ops: [{ d: '2026-11-05', l: 'PRLV SEPA NETFLIX.COM', m: -13.49, c: 'Loisirs' }, { d: '2026-11-09', l: 'CB CARREFOUR MARKET', m: -52, c: 'Courses' }, { d: '2026-11-22', l: 'CB CARREFOUR MARKET', m: -70, c: 'Courses' }, { d: '2026-11-28', l: 'VIR SALAIRE', m: 1900, c: 'Revenus' }] },
    };
    const a = abonnements(releves);
    expect(a).toHaveLength(1);
    expect(a[0].montant).toBeCloseTo(13.49);
    expect(a[0].parAn).toBe(162);
    expect(a[0].actif).toBe(true);
  });
});

describe('notifications', () => {
  const principal = {
    expenses: { e1: { label: 'Courses', amount: 300, owner: 'commun', order: 0 }, e2: { label: 'Loyer', amount: 800, owner: 'commun', order: 1 } },
    releves: { '2026-11_commun': { ops: [{ d: '2026-11-03', l: 'CB CARREFOUR', m: -350, c: 'Courses' }, { d: '2026-11-05', l: 'LOYER', m: -800, c: 'Loyer' }] } },
  };
  it('rappelle de clôturer le mois dernier et signale le dépassement une seule fois', async () => {
    const { aEnvoyer } = await import('../../scripts/notifications.mjs');
    const l = aEnvoyer(principal, [], new Date('2026-12-02T08:00:00Z'));
    expect(l.map((x) => x.tag)).toEqual(['cloture', 'depasse']);
    expect(l[1].body).toContain('350');
    const deja = { ...principal, notifs: { envoyees: { 'cloture-2026-11': 'x', 'depasse-2026-11-Courses': 'x' } } };
    expect(aEnvoyer(deja, [], new Date('2026-12-02T08:00:00Z'))).toEqual([]);
  });
  it('pas de rappel si le mois est clôturé ou après le 10', async () => {
    const { aEnvoyer } = await import('../../scripts/notifications.mjs');
    expect(aEnvoyer({}, [{ month: '2026-11' }], new Date('2026-12-02T08:00:00Z'))).toEqual([]);
    expect(aEnvoyer({}, [], new Date('2026-12-15T08:00:00Z'))).toEqual([]);
  });
});

describe('Apple Pay et remboursements', () => {
  it('lit les montants envoyés par le raccourci', async () => {
    const { lireMontantAP } = await import('./releves.js');
    expect(lireMontantAP('12,50 €')).toBe(12.5);
    expect(lireMontantAP('€12.50')).toBe(12.5);
    expect(lireMontantAP('1 234,56 €')).toBe(1234.56);
    expect(lireMontantAP('1,234.56')).toBe(1234.56);
    expect(lireMontantAP('abc')).toBeNull();
  });
  it('range un achat Apple Pay en dépense perso, puis le remplace par la ligne du relevé', async () => {
    const { achatsApplePay, rapprocherApplePay } = await import('./releves.js');
    const ajout = achatsApplePay([{ qui: 'flo', montant: '23,40 €', marchand: 'Boulangerie', date: '2026-12-10T08:12:00+01:00' }], () => 'Courses');
    expect(ajout['2026-12_flo'][0]).toEqual({ d: '2026-12-10', l: 'Boulangerie', m: -23.4, c: 'Courses', ap: 1 });
    const { categories, retirer } = rapprocherApplePay([{ date: '2026-12-12', libelle: 'CB BOULANGERIE', montant: -23.4 }, { date: '2026-12-12', libelle: 'CB AUTRE', montant: -9 }], 'flo', { '2026-12_flo': { ops: ajout['2026-12_flo'] } });
    expect(categories.get(0)).toBe('Courses');
    expect(categories.has(1)).toBe(false);
    expect([...retirer['2026-12_flo']]).toEqual([0]);
  });
  it('compte un virement du commun vers Flo comme remboursement, des deux côtés', async () => {
    const { classerVirements, reelContrePrevu, REMB } = await import('./releves.js');
    const releves = { '2026-12_flo': { ops: [{ d: '2026-12-15', l: 'VIR DE M ET MME', m: 80, c: 'Revenus' }, { d: '2026-12-10', l: 'Boulangerie', m: -80, c: 'Courses', ap: 1 }] } };
    const commun = [{ date: '2026-12-14', libelle: 'VIR VERS FLO', montant: -80 }, { date: '2026-12-01', libelle: 'VIR SEPA LOYER AGENCE', montant: -800 }];
    const { forcer, corrections } = classerVirements(commun, 'commun', releves);
    expect(forcer.get(0)).toBe(REMB);
    expect(forcer.has(1)).toBe(false);
    expect(corrections['2026-12_flo'].get(0)).toBe(REMB);
    // Côté Flo : 80 dépensés, 80 remboursés -> 0 ; côté commun : 80 de dépense commune.
    const flo = reelContrePrevu([{ montant: 80, categorie: REMB }, { montant: -80, categorie: 'Courses' }], []);
    expect(flo.reduce((t, x) => t + x.reel, 0)).toBe(0);
  });
  it('sans relevé perso, un virement émis par le compte commun est un remboursement', async () => {
    const { classerVirements, REMB } = await import('./releves.js');
    const { forcer } = classerVirements([{ date: '2026-12-14', libelle: 'VIREMENT EMIS M FLO', montant: -45 }, { date: '2026-12-14', libelle: 'VIR VERS LIVRET A', montant: -100 }], 'commun', {});
    expect(forcer.get(0)).toBe(REMB);
    expect(forcer.has(1)).toBe(false);
  });
});

import { iconeDe, ICONES } from './icones.js';
describe('icônes par catégorie', () => {
  it('devine la catégorie depuis le libellé', () => {
    expect(iconeDe('Courses')).toBe('courses');
    expect(iconeDe('Croquettes Willow')).toBe('animaux');
    expect(iconeDe('Assurance voiture')).toBe('assurance');
    expect(iconeDe('Essence')).toBe('essence');
    expect(iconeDe('Électricité')).toBe('energie');
    expect(iconeDe('Repas midi Flo')).toBe('repas');
    expect(iconeDe('Box internet')).toBe('internet');
    expect(iconeDe('Truc bizarre')).toBe('autre');
    expect(ICONES[iconeDe('Loyer')]).toBeTruthy();
  });
});

describe('Sauvegarde et restauration', () => {
  it('garde les objectifs et leur lien avec un placement', () => {
    const d = lireFichier(JSON.stringify({ expenses: [], savings: [{ id: 's1', label: 'Livret A', balance: 10 }], objectifs: [{ id: 'o1', label: 'Voyage', cible: 100, placement: 's1' }] }));
    const s = versStockage(d);
    expect(s.savings.s1.label).toBe('Livret A');
    expect(s.objectifs.o1.placement).toBe('s1');
  });
  it('ne touche pas aux réglages des comptes', () => {
    expect(reglagesGardes({ themes: { a: 'radio' }, notifs: { appareils: {} }, expenses: {} })).toEqual({ themes: { a: 'radio' }, notifs: { appareils: {} } });
  });
});
