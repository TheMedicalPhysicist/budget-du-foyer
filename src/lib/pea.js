// Portefeuille PEA : achats lus sur les relevés du compte espèces PEA, valorisés au cours actuel.
// Les cours sont récupérés chaque soir de bourse par une tâche automatique (voir scripts/cours-pea.mjs).

const sans = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Libellé du relevé -> symbole Yahoo Finance. Complétable dans l'appli pour les autres titres.
export const TITRES_CONNUS = [
  [/pea msci world|pea monde/, 'DCAM.PA'],
  [/msci world swap pea|ishares.*world.*pea/, 'WPEA.PA'],
  [/easy s&p 500|bnpp.*s&p/, 'ESE.PA'],
  [/pea s&p 500/, 'PSP5.PA'],
  [/pea nasdaq|nasdaq-100.*pea/, 'PUST.PA'],
  [/pea msci europe/, 'PCEU.PA'],
  [/pea (emergent|em\b|msci em)/, 'PAEEM.PA'],
  [/stoxx europe 600/, 'ETZ.PA'],
  [/cac 40/, 'CAC.PA'],
  [/cellectis/, 'ALCLS.PA'],
  [/valneva/, 'VLA.PA'],
  [/fermentalg/, 'ALGAE.PA'],
];
export const tickerPour = (nom) => (TITRES_CONNUS.find(([re]) => re.test(sans(nom))) || [null, ''])[1];

/** Le relevé est-il celui d'un compte espèces PEA ? */
export const estPEA = (titulaire) => /\bpea\b/i.test(sans(titulaire));

/** Clé de stockage d'un symbole (pas de point dans les noms de champs). */
export const cleCours = (t) => String(t).toUpperCase().replace(/[^A-Z0-9]/g, '_');

/**
 * Opérations d'un relevé PEA -> achats { cle, date, nom, montant, ticker } et frais remboursés.
 * Deux achats identiques le même jour gardent des clés distinctes (n° d'ordre), et réimporter le même relevé ne crée pas de doublon.
 */
export function lireAchatsPEA(ops) {
  const vus = {};
  const achats = [];
  let rembourse = 0;
  for (const o of ops) {
    const lib = o.libelle.replace(/\s+·.*$/, '');
    if (o.montant < 0 && /^achat\s+/i.test(lib)) {
      const nom = lib.replace(/^achat\s+/i, '').trim();
      const base = `${o.date}|${sans(nom)}|${-o.montant}`;
      vus[base] = (vus[base] || 0) + 1;
      achats.push({ cle: 'a' + hache(base + '|' + vus[base]), date: o.date, nom, montant: -o.montant, ticker: tickerPour(nom) });
    } else if (o.montant > 0 && /frais/i.test(lib)) rembourse += o.montant;
  }
  return { achats, rembourse: Math.round(rembourse * 100) / 100 };
}
function hache(t) {
  let h = 2166136261;
  for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h.toString(36);
}

/** Nombre de parts achetées : montant / cours du jour, en laissant la place aux frais. */
export function estimerQuantite(montant, prix) {
  if (!(prix > 0)) return null;
  return Math.max(1, Math.floor(montant / prix + 0.2));
}

/** Lignes du portefeuille, regroupées par titre. */
export function portefeuille(achats, cours) {
  const parTitre = {};
  for (const [cle, a] of Object.entries(achats || {})) {
    const prixActuel = a.ticker ? cours?.[cleCours(a.ticker)]?.prix : null;
    const k = a.ticker || 'sans:' + sans(a.nom);
    const l = (parTitre[k] ||= { ticker: a.ticker || '', nom: a.nom, quantite: 0, investi: 0, achats: 0, inconnu: false, cles: [] });
    l.cles.push(cle);
    let q = Number.isFinite(Number(a.quantite)) && a.quantite !== '' && a.quantite != null ? Number(a.quantite) : a.quantiteEstimee;
    // En attendant l'estimation au cours du jour d'achat, on se base sur le cours actuel.
    if (q == null && prixActuel) { q = estimerQuantite(Number(a.montant) || 0, prixActuel); l.approx = true; }
    if (q == null) l.inconnu = true; else l.quantite += Number(q);
    l.investi += Number(a.montant) || 0;
    l.achats += 1;
  }
  return Object.values(parTitre).map((l) => {
    const c = l.ticker ? cours?.[cleCours(l.ticker)] : null;
    const valeur = c && !l.inconnu ? l.quantite * c.prix : null;
    return {
      ...l, nomCours: c?.nom || '', cours: c?.prix ?? null, coursLe: c?.le || null,
      pru: l.quantite > 0 ? l.investi / l.quantite : null,
      valeur, plusValue: valeur != null ? valeur - l.investi : null,
      pct: valeur != null && l.investi > 0 ? valeur / l.investi - 1 : null,
    };
  }).sort((a, b) => (b.valeur ?? b.investi) - (a.valeur ?? a.investi));
}
