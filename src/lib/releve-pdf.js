// Lecture des relevés de compte en PDF (format Crédit Agricole, et banques au format proche :
// colonnes Date / Libellé / Débit / Crédit). Le fichier est lu dans le navigateur, rien n'est envoyé.

const MOIS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
const sans = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const MONTANT = /^-?\d{1,3}(?:[  .]\d{3})*,\d{2}$/;
const DATE_COURTE = /^(\d{2})[./](\d{2})$/;
const montant = (t) => Number(t.replace(/[  .]/g, '').replace(',', '.'));

/** Regroupe les morceaux de texte d'une page en lignes (même hauteur à 2 points près). */
export function enLignes(items) {
  const tries = items.filter((i) => i.str.trim()).sort((a, b) => b.y - a.y || a.x - b.x);
  const lignes = [];
  for (const it of tries) {
    const l = lignes.find((x) => Math.abs(x.y - it.y) <= 2.5);
    if (l) l.items.push(it); else lignes.push({ y: it.y, items: [it] });
  }
  for (const l of lignes) l.items.sort((a, b) => a.x - b.x);
  return lignes.sort((a, b) => b.y - a.y);
}

/**
 * pages : [[{ x, y, str }]] (une liste de morceaux de texte par page).
 * Renvoie { ops: [{ date, libelle, montant }], titulaire, commun }.
 * Les achats par carte à débit différé sont repris un par un, et la ligne « Dépenses Carte » qui les regroupe est ignorée.
 */
export function lireRelevePDF(pages) {
  const toutes = pages.flatMap((p) => enLignes(p));
  const texte = (l) => l.items.map((i) => i.str).join(' ');
  // Date d'arrêté : sert à retrouver l'année des dates « JJ.MM ».
  let an = new Date().getFullYear(), moisArrete = 12;
  for (const l of toutes) {
    const m = sans(texte(l)).match(/date d'arrete\s*:\s*(\d{1,2})\s+([a-z]+)\s+(\d{4})/);
    if (m) { an = Number(m[3]); moisArrete = MOIS.indexOf(m[2]) + 1 || 12; break; }
  }
  const titulaire = toutes.map(texte).find((t) => /compte (cheque|courant|de depot)/.test(sans(t)) && / - /.test(t)) || '';
  const carteDetaillee = toutes.some((l) => /montant preleve au/.test(sans(texte(l))));

  const ops = [];
  let colonne = null; // limite entre Débit et Crédit
  let derniere = null;
  for (const l of toutes) {
    const t = sans(texte(l));
    const iDeb = l.items.find((i) => sans(i.str).trim() === 'debit');
    const iCre = l.items.find((i) => sans(i.str).trim() === 'credit');
    if (iDeb && iCre) { colonne = (iDeb.x + iCre.x) / 2 + 10; derniere = null; continue; }
    if (colonne == null) continue;
    if (/total des operations|ancien solde|nouveau solde|montant preleve|^page |releve de comptes|date d'arrete/.test(t)) { derniere = null; continue; }
    const premier = l.items[0].str.trim().match(DATE_COURTE);
    const montants = l.items.filter((i) => MONTANT.test(i.str.trim()));
    if (premier && montants.length) {
      const j = Number(premier[1]), mo = Number(premier[2]);
      const annee = mo > moisArrete ? an - 1 : an;
      const texteLib = l.items.filter((i) => !MONTANT.test(i.str.trim()) && !DATE_COURTE.test(i.str.trim()) && i.str.trim() !== '¨' && i.str.trim() !== 'þ')
        .map((i) => i.str.trim()).join(' ').replace(/\s+/g, ' ').replace(/^\*\*\s*/, '');
      const a = montants[montants.length - 1];
      const val = montant(a.str.trim());
      const op = { date: `${annee}-${String(mo).padStart(2, '0')}-${String(j).padStart(2, '0')}`, libelle: texteLib.slice(0, 120), montant: a.x < colonne ? -val : val };
      // Ligne qui regroupe les achats carte détaillés plus bas : on garde le détail.
      if (carteDetaillee && /depenses carte/.test(sans(texteLib))) { derniere = null; continue; }
      ops.push(op);
      derniere = op;
    } else if (derniere && !montants.length && l.items[0].x > (pages[0]?.[0]?.x ?? 0) && !premier) {
      // Ligne de détail sous l'opération : on l'ajoute au libellé si elle apporte quelque chose (ex. « Salaire »).
      const suite = texte(l).replace(/[¨þ]/g, '').trim();
      if (suite && !sans(derniere.libelle).includes(sans(suite).slice(0, 12)) && derniere.libelle.length < 100) {
        derniere.libelle = (derniere.libelle + ' · ' + suite).slice(0, 120);
      }
      derniere = null; // une seule ligne de détail suffit
    }
  }
  if (!ops.length) throw new Error("Aucune opération trouvée dans ce PDF. Il faut un relevé avec les colonnes Débit et Crédit.");
  return { ops: ops.filter((o) => o.montant !== 0), titulaire, commun: / ou (mme|mle|mlle|madame|monsieur|m\.)/i.test(titulaire) };
}

/** Extrait les morceaux de texte d'un PDF (navigateur). */
export async function textePDF(donnees) {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const doc = await pdfjs.getDocument({ data: donnees }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const tc = await (await doc.getPage(i)).getTextContent();
    pages.push(tc.items.map((it) => ({ x: it.transform[4], y: it.transform[5], str: it.str })));
  }
  return pages;
}

/**
 * Repère les virements entre vos propres comptes : un débit sur un compte et un crédit du même montant
 * sur un autre, à 3 jours près. Renvoie les index des opérations concernées dans `ops`.
 */
export function virementsInternes(ops, autres) {
  const jours = (d) => Date.parse(d) / 864e5;
  const out = new Set();
  ops.forEach((o, i) => {
    if (autres.some((a) => Math.abs(a.montant + o.montant) < 0.005 && Math.abs(jours(a.date) - jours(o.date)) <= 3)) out.add(i);
  });
  return out;
}
