// Icônes par catégorie (traits simples, 24 × 24) : on devine la catégorie d'après le nom de la ligne.
export const ICONES = {
  courses: 'M3 4h2l2.4 11h10.2L20 7H6.2M9 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM17 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
  maison: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6',
  energie: 'M13 2L4 14h7l-1 8 9-12h-7l1-8z',
  gaz: 'M12 22c4 0 7-3 7-7 0-4-3-6-4-9-1 2-2 3-3 3 0-2-1-4-3-6 0 4-4 7-4 12 0 4 3 7 7 7z',
  eau: 'M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z',
  assurance: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z',
  sport: 'M6 8v8M18 8v8M3 10v4M21 10v4M6 12h12',
  animaux: 'M8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM16 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM4.5 14a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6zM19.5 14a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6zM12 13c-3 0-5 3-5 5.5 0 1.5 1.5 2 2.5 1.5s1.5-.5 2.5-.5 1.5 0 2.5.5 2.5 0 2.5-1.5C17 16 15 13 12 13z',
  internet: 'M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 19.5h.01',
  telephone: 'M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM11 18h2',
  voiture: 'M5 16V11l2-5h10l2 5v5M3 16h18v3H3zM7 19v2M17 19v2M7.5 13.5h.01M16.5 13.5h.01',
  essence: 'M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M4 10h10M14 8l3 3v6a1.5 1.5 0 0 0 3 0V8l-3-3',
  sante: 'M20 8.5c0 5-8 11-8 11s-8-6-8-11A4.5 4.5 0 0 1 12 6a4.5 4.5 0 0 1 8 2.5zM12 10v5M9.5 12.5h5',
  repas: 'M7 2v8M5 2v5a2 2 0 0 0 4 0V2M7 10v12M17 2c-2 1-3 3-3 6s1 4 3 4v10',
  banque: 'M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18',
  loisirs: 'M5 8h14l-1 13H6L5 8zM9 8V6a3 3 0 0 1 6 0v2',
  abonnement: 'M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3M18 3v4h-4M6 21v-4h4',
  vacances: 'M2 16l20-6-3-3-6 2-6-5-2 1 4 6-4 1-2-2-1 1 3 4z',
  impots: 'M6 2h9l4 4v16H6zM14 2v5h5M9 12h7M9 16h7',
  epargne: 'M5 11c0-3 3-6 7.5-6 3.5 0 6.5 2 6.5 5.5 0 1.5-.5 2.5-1.5 3.5V18h-3v-2h-4v2h-3v-3C6 14 5 12.5 5 11zM2 10.5c1 0 2 .5 3 1.5M15 9h.01',
  revenus: 'M12 19V5M6 11l6-6 6 6',
  virement: 'M4 8h14l-3-3M20 16H6l3 3',
  cadeau: 'M3 9h18v4H3zM5 13v8h14v-8M12 9v12M12 9c-2-4-6-4-6-1.5S9 9 12 9zM12 9c2-4 6-4 6-1.5S15 9 12 9z',
  livre: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 21h15',
  vetements: 'M8 3l4 2 4-2 5 4-3 3-2-1v12H8V9l-2 1-3-3z',
  autre: 'M20 12l-8 8-9-9V3h8l9 9zM7.5 7.5h.01',
};

const REGLES = [
  [/course|supermarch|carrefour|leclerc|auchan|lidl|intermarch|monoprix|aldi|alimenta|drive/i, 'courses'],
  [/loyer|maison|logement|habitation|foncier|syndic|charges? de copro/i, 'maison'],
  [/[ée]lec|edf|engie|total ?[ée]nergie|[ée]nergie/i, 'energie'],
  [/gaz/i, 'gaz'],
  [/\beau\b|veolia|saur/i, 'eau'],
  [/mutuelle|sant[ée]|m[ée]decin|pharma|dentist|docteur|h[oô]pital|kin[ée]|optique/i, 'sante'],
  [/assurance|maif|macif|matmut|axa|groupama|allianz|gmf|mma/i, 'assurance'],
  [/sport|salle|fitness|basic.?fit|piscine|club|gym|d[ée]cathlon/i, 'sport'],
  [/chat|chien|willow|\bace\b|croquette|p[aâ]t[ée]e|liti[èe]re|v[ée]t[ée]rinaire|animal|animaux/i, 'animaux'],
  [/box|internet|fibre|wifi|freebox|livebox|bbox/i, 'internet'],
  [/t[ée]l[ée]phone|\btel\b|mobile|forfait|free mobile|sfr|orange|bouygues|sosh|red by/i, 'telephone'],
  [/essence|carburant|gasoil|diesel|station|p[ée]age|total ?access|esso|shell|bp\b/i, 'essence'],
  [/voiture|auto|garage|entretien|parking|pneu|contr[ôo]le tech/i, 'voiture'],
  [/repas|resto|restaurant|midi|cantine|d[ée]jeuner|uber ?eats|deliveroo|boulang|caf[ée]|mcdo|burger/i, 'repas'],
  [/pr[êe]t|emprunt|cr[ée]dit|banque|frais bancaire|cotisation carte/i, 'banque'],
  [/netflix|spotify|disney|deezer|canal|prime|abonnement|youtube|icloud|apple\.com|google one/i, 'abonnement'],
  [/vacance|voyage|h[ôo]tel|avion|train|sncf|airbnb|booking|billet/i, 'vacances'],
  [/imp[ôo]t|taxe|urssaf|cotisations? sociales|carpimko|cipav|carcdsf/i, 'impots'],
  [/[ée]pargne|livret|pel\b|pea\b|placement|assurance.vie/i, 'epargne'],
  [/revenu|salaire|paie|honoraires/i, 'revenus'],
  [/virement|remboursement/i, 'virement'],
  [/cadeau|no[ëe]l|anniversaire/i, 'cadeau'],
  [/loisir|cin[ée]ma|sortie|concert|jeu|fnac|amazon|shopping/i, 'loisirs'],
  [/livre|librairie|formation|[ée]cole|cours/i, 'livre'],
  [/v[êe]tement|habit|zara|h&m|chaussure|uniqlo/i, 'vetements'],
];

/** Nom de l'icône qui correspond le mieux au libellé (« autre » si rien ne colle). */
export function iconeDe(libelle) {
  const t = String(libelle || '');
  for (const [re, k] of REGLES) if (re.test(t)) return k;
  return 'autre';
}

/** Icône d'un type de placement. */
export function iconePlacement(type) {
  return { pea: 'revenus', cto: 'revenus', av: 'assurance', pel: 'maison', cel: 'maison' }[type] || 'epargne';
}
