// Tâche du soir : récupère le cours des titres du PEA (Yahoo Finance) et l'écrit dans la base du foyer.
// Les titres détenus sont lus dans Firestore : ils n'apparaissent ni dans ce dépôt ni dans les journaux.
// Secret GitHub nécessaire : FIREBASE_SA (clé de compte de service Firebase, au format JSON).

const cleCours = (t) => String(t).toUpperCase().replace(/[^A-Z0-9]/g, '_');
const estimerQuantite = (montant, prix) => (prix > 0 ? Math.max(1, Math.floor(montant / prix + 0.2)) : null);

export async function historique(ticker) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?range=5y&interval=1d`;
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (budget-du-foyer)' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const d = (await r.json()).chart?.result?.[0];
  if (!d) throw new Error('symbole inconnu');
  const jours = (d.timestamp || []).map((t, i) => [new Date(t * 1000).toISOString().slice(0, 10), d.indicators.quote[0].close[i]]).filter(([, v]) => v != null);
  return {
    prix: d.meta.regularMarketPrice,
    devise: d.meta.currency,
    nom: d.meta.longName || d.meta.shortName || ticker,
    le: new Date(d.meta.regularMarketTime * 1000).toISOString(),
    coursAu: (date) => (jours.find(([j]) => j >= date) || jours[jours.length - 1] || [null, null])[1],
  };
}

/** Calcule les mises à jour à écrire (pure, testable sans base). */
export async function majPEA(pea, charger = historique) {
  const achats = pea?.achats || {};
  const tickers = [...new Set(Object.values(achats).map((a) => a.ticker).filter(Boolean))];
  const maj = {};
  let erreurs = 0;
  for (const t of tickers) {
    try {
      const h = await charger(t);
      maj[`pea.cours.${cleCours(t)}`] = { ticker: t, prix: h.prix, devise: h.devise, nom: h.nom, le: h.le };
      for (const [id, a] of Object.entries(achats)) {
        if (a.ticker !== t) continue;
        const q = estimerQuantite(Number(a.montant), h.coursAu(a.date));
        if (q != null && q !== a.quantiteEstimee) maj[`pea.achats.${id}.quantiteEstimee`] = q;
      }
    } catch (e) {
      erreurs++;
      maj[`pea.cours.${cleCours(t)}.erreur`] = String(e.message || e).slice(0, 80);
    }
  }
  maj['pea.majLe'] = new Date().toISOString();
  return { maj, tickers: tickers.length, erreurs };
}

async function principal() {
  if (!process.env.FIREBASE_SA) { console.log('Secret FIREBASE_SA absent : rien à faire.'); return; }
  const { initializeApp, cert } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SA)) });
  const ref = getFirestore().doc('foyer/principal');
  const snap = await ref.get();
  if (!snap.exists) { console.log('Base vide.'); return; }
  const { maj, tickers, erreurs } = await majPEA(snap.data().pea);
  await ref.update(maj);
  console.log(`Cours mis à jour : ${tickers - erreurs} titre(s), ${erreurs} erreur(s).`);
}

if (import.meta.url === `file://${process.argv[1]}`) principal().catch((e) => { console.error(e.message); process.exit(1); });
