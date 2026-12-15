// Revenus, cotisations et impôt, calculés avec les règles officielles du simulateur de l'Urssaf
// (mon-entreprise.urssaf.fr, bibliothèques ouvertes « modele-ti » et « modele-social », moteur publicodes).
import Engine from 'publicodes';
import reglesTI from 'modele-ti';
import reglesSalarie from 'modele-social';

const silencieux = { logger: { log() {}, warn() {}, error() {} } };
let moteurs = null;
const charger = () => (moteurs ||= { ti: new Engine(reglesTI, silencieux), sal: new Engine(reglesSalarie, silencieux) });

// Abattement forfaitaire de 10 % sur les salaires (revenus 2025, déclaration 2026).
export const ABATTEMENT = { taux: 0.1, min: 509, max: 14555 };
export const abattement = (net) => (net <= 0 ? 0 : Math.min(net, Math.max(ABATTEMENT.min, Math.min(ABATTEMENT.max, net * ABATTEMENT.taux))));

// Même situation que la page « chirurgien-dentiste » du simulateur de l'Urssaf.
const DENTISTE = {
  'entreprise . imposition': "'IR'",
  'entreprise . EI': 'oui',
  'entreprise . activité': "'libérale'",
  'entreprise . activité . libérale . réglementée': 'oui',
  'indépendant . profession libérale . réglementée . métier': "'santé . chirurgien-dentiste'",
  'impôt . méthode de calcul': "'barème standard'",
};

const PL = 'indépendant . profession libérale . réglementée . ';
export const POSTES_COTISATIONS = [
  ['indépendant . cotisations et contributions . cotisations . maladie-maternité', 'Maladie-maternité (après participation de l\'Assurance maladie)'],
  ['indépendant . cotisations et contributions . cotisations . indemnités journalières', 'Indemnités journalières'],
  ['indépendant . cotisations et contributions . cotisations . allocations familiales', 'Allocations familiales'],
  ['indépendant . cotisations et contributions . cotisations . retraite de base', 'Retraite de base (CNAVPL)'],
  ['indépendant . cotisations et contributions . cotisations . retraite complémentaire', 'Retraite complémentaire (CARCDSF)'],
  ['indépendant . cotisations et contributions . cotisations . PCV', 'Prestations complémentaires de vieillesse (PCV)'],
  ['indépendant . cotisations et contributions . cotisations . invalidité et décès', 'Invalidité-décès (CARCDSF)'],
  ['indépendant . cotisations et contributions . CSG-CRDS', 'CSG-CRDS'],
  ['indépendant . cotisations et contributions . contributions spéciales', 'CURPS et contribution maladie additionnelle'],
  ['indépendant . cotisations et contributions . formation professionnelle', 'Formation professionnelle'],
];

function situationLaura(l) {
  const s = { ...DENTISTE };
  if (l.mode === 'recettes') {
    s["entreprise . chiffre d'affaires"] = `${Math.max(0, l.recettes)} €/an`;
    s['entreprise . charges'] = `${Math.max(0, l.charges)} €/an`;
    s[PL + 'PAMC . recettes activité conventionnée'] = `${Math.max(0, l.recettes - Math.max(0, l.nonConventionnees))} €/an`;
  } else {
    s['indépendant . rémunération . nette'] = `${Math.max(0, l.netAnnuel)} €/an`;
  }
  if (l.depassements > 0) s[PL + "PAMC . dépassements d'honoraire"] = `${l.depassements} €/an`;
  return s;
}

/**
 * p = { flo: { netMensuel, cadre }, laura: { mode: 'net'|'recettes', netAnnuel, recettes, charges, nonConventionnees, depassements },
 *       enfants }
 * Renvoie le détail pour Flo (salarié), Laura (libérale) et l'impôt : séparés (union libre) et en couple (mariés/pacsés).
 */
export function calculer(p) {
  const { ti, sal } = charger();
  const enfants = { 'impôt . foyer fiscal . enfants à charge': `${Math.max(0, Math.round(p.enfants || 0))} enfant` };
  const v = (e, k) => { const r = e.evaluate({ valeur: k, unité: '€/an' }).nodeValue; return typeof r === 'number' && Number.isFinite(r) ? r : 0; };

  // Flo : salarié
  sal.setSituation({ 'salarié . contrat . statut cadre': p.flo.cadre === false ? 'non' : 'oui', 'salarié . rémunération . net . à payer avant impôt': `${Math.max(0, p.flo.netMensuel)} €/mois` });
  const floNet = Math.max(0, p.flo.netMensuel) * 12;
  const floNetImposable = p.flo.netMensuel > 0 ? v(sal, 'salarié . rémunération . net . imposable') : 0;
  const flo = { brut: p.flo.netMensuel > 0 ? v(sal, 'salarié . contrat . salaire brut') : 0, net: floNet, netImposable: floNetImposable, abattement: abattement(floNetImposable) };
  flo.imposable = floNetImposable - flo.abattement;

  // Laura : chirurgien-dentiste libérale
  ti.setSituation(situationLaura(p.laura));
  const laura = {
    recettes: v(ti, "entreprise . chiffre d'affaires"),
    charges: v(ti, 'entreprise . charges'),
    cotisations: v(ti, 'indépendant . cotisations et contributions'),
    net: v(ti, 'indépendant . rémunération . nette'),
    postes: POSTES_COTISATIONS.map(([k, nom]) => ({ nom, montant: v(ti, k) })).filter((x) => Math.abs(x.montant) >= 0.5),
    participationCPAM: v(ti, PL + 'PAMC . participation CPAM'),
  };
  laura.impotSeule = v(ti, 'indépendant . rémunération . impôt');
  laura.imposable = v(ti, 'entreprise . résultat fiscal');

  // Laura et Flo mariés ou pacsés : une seule déclaration.
  ti.setSituation({ ...situationLaura(p.laura), ...enfants, 'impôt . foyer fiscal . situation de famille': "'couple'", 'impôt . foyer fiscal . autres revenus imposables': `${Math.round(flo.imposable)} €/an` });
  const impotCouple = v(ti, 'indépendant . rémunération . impôt');

  // Flo seul (union libre) : barème sur son salaire imposable.
  ti.setSituation({ 'impôt . méthode de calcul': "'barème standard'", ...enfants, 'impôt . foyer fiscal . autres revenus imposables': `${Math.round(flo.imposable)} €/an` });
  flo.impotSeul = Math.max(0, v(ti, 'impôt . barème standard . impôt net . après décote'));
  // Avec des enfants, on les rattache à la déclaration de Laura en union libre (cas le plus courant).
  if (p.enfants) {
    ti.setSituation({ ...situationLaura(p.laura), ...enfants });
    laura.impotSeule = v(ti, 'indépendant . rémunération . impôt');
    ti.setSituation({ 'impôt . méthode de calcul': "'barème standard'", 'impôt . foyer fiscal . autres revenus imposables': `${Math.round(flo.imposable)} €/an` });
    flo.impotSeul = Math.max(0, v(ti, 'impôt . barème standard . impôt net . après décote'));
  }
  const total = flo.imposable + laura.imposable;
  return {
    flo, laura,
    separes: flo.impotSeul + laura.impotSeule,
    couple: impotCouple,
    partFloCouple: total > 0 ? flo.imposable / total : 0,
  };
}
