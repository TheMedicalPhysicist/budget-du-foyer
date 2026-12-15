import { describe, it, expect } from 'vitest';
import { calculer, abattement } from './fiscal.js';

describe('impôt et cotisations (règles Urssaf)', () => {
  const p = { flo: { netMensuel: 2000, cadre: true }, laura: { mode: 'net', netAnnuel: 48000 }, enfants: 0 };
  const r = calculer(p);
  it('Flo : net imposable un peu au-dessus du net', () => {
    expect(r.flo.netImposable).toBeGreaterThan(24000);
    expect(r.flo.netImposable).toBeLessThan(26500);
    expect(r.flo.brut).toBeGreaterThan(r.flo.netImposable);
  });
  it('Laura : recettes = net + cotisations, et les postes font le total', () => {
    expect(r.laura.net).toBeCloseTo(48000, 0);
    expect(r.laura.recettes).toBeCloseTo(r.laura.net + r.laura.cotisations + r.laura.charges, -1);
    const somme = r.laura.postes.reduce((s, x) => s + x.montant, 0);
    expect(somme).toBeCloseTo(r.laura.cotisations, -1);
  });
  it('impôt : le couple paie au plus autant que deux déclarations séparées', () => {
    expect(r.couple).toBeGreaterThan(0);
    expect(r.couple).toBeLessThanOrEqual(r.separes + 1);
  });
  it('mode recettes', () => {
    const q = calculer({ ...p, laura: { mode: 'recettes', recettes: 150000, charges: 60000, nonConventionnees: 10000, depassements: 0 } });
    expect(q.laura.recettes).toBe(150000);
    expect(q.laura.net).toBeCloseTo(150000 - 60000 - q.laura.cotisations, -1);
  });
  it('abattement de 10 % borné', () => {
    expect(abattement(1000)).toBe(509);
    expect(abattement(30000)).toBe(3000);
    expect(abattement(500000)).toBe(14555);
  });
});
