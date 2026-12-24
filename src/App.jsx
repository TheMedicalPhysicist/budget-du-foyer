import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ICONES, iconeDe, iconePlacement } from './lib/icones.js';
import { collection, doc, getDocs, setDoc, deleteDoc } from 'firebase/firestore';
import { db } from './firebase.js';
import { useFoyer } from './useFoyer.js';
import { foyerVide, lireFichier } from './lib/donnees.js';
import {
  n, budget, epargne, maison, objectifApport, projection, valeurFuture, partage, euros, pct, scenario,
} from './lib/calculs.js';
import { TYPES, analyser, progressionObjectifs } from './lib/placements.js';
import {
  lireCSV, categoriser, reelContrePrevu, motCle, fusionner, opsDuMois, moisReleves, depenseReelle, aPurger, abonnements, classerVirements, rapprocherApplePay, achatsApplePay, REMB,
} from './lib/releves.js';
import { cleReleve } from './lib/donnees.js';
import { lireRelevePDF, textePDF } from './lib/releve-pdf.js';
import { estPEA, lireAchatsPEA, portefeuille, cleCours } from './lib/pea.js';
import { etatObjectif, bilanAnnee, libelleMois } from './lib/objectifs.js';
import { nouvelleCle, resumeWidget, scriptWidget } from './lib/widget.js';
import { lireTheme, choisirTheme, themeChoisi, THEME_DE } from './theme.js';

const PROPRIOS = { commun: 'Commun', flo: 'Flo', laura: 'Laura' };
const ONGLETS = [
  ['accueil', 'Accueil', 'M3 10.5L12 3l9 7.5M5 9v12h5v-6h4v6h5V9'],
  ['budget', 'Budget', 'M4 6h16M4 12h16M4 18h10'],
  ['epargne', 'Épargne', 'M12 3v18M7 8h7.5a2.5 2.5 0 0 1 0 5H9.5a2.5 2.5 0 0 0 0 5H17'],
  ['maison', 'Maison', 'M12 15.5a4.5 4.5 0 1 1-9 0a4.5 4.5 0 1 1 9 0M10.8 12.2L20 3M16 7l3.5 3.5'],
  ['projets', 'Projets', 'M4 19V9M10 19V5M16 19v-7M22 19H2'],
  ['revenus', 'Impôts', 'M9 14l6-6M9.5 8.5h.01M14.5 13.5h.01M5 3h14v18l-3.5-2-3.5 2-3.5-2L5 21z'],
  ['releves', 'Relevés', 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6'],
  ['historique', 'Historique', 'M12 7v5l3 2M3 12a9 9 0 1 0 3-6.7M3 4v4h4'],
];
// Couleur et phrase d'aide de chaque section, pour les repérer d'un coup d'œil.
const SECTIONS = {
  accueil: { couleur: '#5B6CFF', aide: "L'essentiel du mois en un coup d'œil" },
  budget: { couleur: '#2F5FE0', aide: 'Salaires, dépenses et part de chacun' },
  epargne: { couleur: '#0F9D6B', aide: 'Livrets, PEA et placements' },
  maison: { couleur: '#E08A2E', aide: 'Apport, crédit et mensualités' },
  projets: { couleur: '#8E5BE8', aide: "Projets et épargne sur 10 ans" },
  revenus: { couleur: '#0E9AA7', aide: 'Cabinet de Laura et impôt du foyer' },
  releves: { couleur: '#C2417A', aide: 'Relevés bancaires, réel contre prévu' },
  historique: { couleur: '#6B7280', aide: 'Mois clôturés et évolution' },
};
const MENU_MOBILE = ['projets', 'maison', 'accueil', 'budget', 'epargne'];
const BARRE = ['accueil', 'budget', 'epargne', 'maison', 'projets'];
const MENU = 'M4 6h16M4 12h16M4 18h16';
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const moisCourant = () => {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
};
const moisPrecedent = (m) => {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(y, mo - 2, 1);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
};
const THEMES = [['auto', 'Auto'], ['clair', 'Clair'], ['sombre', 'Sombre'], ['radio', 'Radiothérapie'], ['dentiste', 'Cabinet dentaire'], ['neon', 'Néon tropical'], ['chalet', 'Noël au chalet'], ['aventure', 'Aventure pixel']];
const nomMois = (m) => {
  const [y, mo] = m.split('-').map(Number);
  return new Date(y, mo - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
};

function Icone({ d, taille = 20 }) {
  return (
    <svg aria-hidden="true" width={taille} height={taille} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
  );
}
/** Pastille d'icône d'une catégorie (devinée d'après le libellé) ou d'un type de placement. */
function IconeCat({ label, type, cle }) {
  const k = cle || (type ? iconePlacement(type) : iconeDe(label));
  return <span className={'ico-cat ico-' + k} aria-hidden="true"><Icone d={ICONES[k]} taille={16} /></span>;
}

const sansAnim = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
/** Chiffre qui défile jusqu'à sa valeur (à l'ouverture, puis à chaque changement). */
function Compteur({ valeur, format = euros, duree = 700 }) {
  const cible = Number(valeur) || 0;
  const [v, setV] = useState(() => (sansAnim() ? cible : 0));
  const depuis = useRef(sansAnim() ? cible : 0);
  useEffect(() => {
    if (sansAnim()) { setV(cible); depuis.current = cible; return undefined; }
    const de = depuis.current, t0 = performance.now();
    let raf;
    const pas = (t) => {
      const k = Math.min(1, (t - t0) / duree), e = 1 - Math.pow(1 - k, 3);
      const x = de + (cible - de) * e;
      setV(x); depuis.current = x;
      if (k < 1) raf = requestAnimationFrame(pas);
    };
    raf = requestAnimationFrame(pas);
    return () => cancelAnimationFrame(raf);
  }, [cible, duree]);
  return <span className="compteur">{format(v)}</span>;
}

/** Petit retour sous le doigt (vibration courte là où le téléphone le permet : Android). */
function vibrer() { try { navigator.vibrate?.(8); } catch { /* rien */ } }

const centimes = (v) => n(v).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const POUBELLE = 'M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14';

export default function App({ user, onLogout }) {
  const { data, auteur, meta, erreur, actions } = useFoyer(user);
  const [onglet, setOngletBrut] = useState('accueil');
  const [menuOuvert, setMenuOuvert] = useState(false);
  const setOnglet = (k) => { setOngletBrut(k); setMenuOuvert(false); window.scrollTo({ top: 0 }); };
  const [toast, setToast] = useState(null);
  const [theme, setTheme] = useState(lireTheme);
  const [mois, setMois] = useState(null); // mois clôturés
  const [rappelMasque, setRappelMasque] = useState(() => localStorage.getItem('budget-rappel') || '');
  // Résumé pour le widget iPhone : calculé à chaque affichage, envoyé seulement s'il a changé.
  const resumeRef = useRef(null);
  const resumeEnvoye = useRef('');
  const [widgetRefus, setWidgetRefus] = useState(false);
  useEffect(() => {
    const r = resumeRef.current;
    if (!r) return undefined;
    const sig = r.cle + JSON.stringify(r.resume);
    if (sig === resumeEnvoye.current) return undefined;
    const t = setTimeout(() => {
      setDoc(doc(db, 'foyer', 'principal', 'widget', r.cle), { ...r.resume, maj: new Date().toISOString() })
        .then(() => { resumeEnvoye.current = sig; setWidgetRefus(false); })
        .catch((err) => { if (err?.code === 'permission-denied') setWidgetRefus(true); });
    }, 2000);
    return () => clearTimeout(t);
  });
  const [bilanMasque, setBilanMasque] = useState(() => localStorage.getItem('budget-bilan') || '');
  // Lien de la notification « bilan de l'année » : ouvre directement le bilan.
  useEffect(() => {
    if (!new URLSearchParams(location.search).has('bilan')) return;
    setOngletBrut('historique');
    sessionStorage.setItem('budget-vers-bilan', '1');
    history.replaceState(null, '', location.pathname);
  }, []);
  useEffect(() => {
    if (onglet !== 'historique' || !sessionStorage.getItem('budget-vers-bilan')) return undefined;
    const t = setTimeout(() => { document.getElementById('bilan')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); sessionStorage.removeItem('budget-vers-bilan'); }, 150);
    return () => clearTimeout(t);
  }, [onglet, Boolean(data)]); // eslint-disable-line
  const chargerMois = async () => {
    try {
      const snap = await getDocs(collection(db, 'foyer', 'principal', 'mois'));
      setMois(snap.docs.map((d) => d.data()).sort((a, c) => a.month.localeCompare(c.month)));
    } catch { setMois([]); }
  };
  const aDesDonnees = Boolean(data);
  // Présentation : cartes repliables (par défaut) ou classique, retenue avec le compte.
  const affichage = data?.affichage?.[user?.uid] || 'repliable';
  const mainRef = useRef(null);
  const etatsCartes = useRef(new Map()); // ouvert/fermé de chaque carte, par onglet et titre
  useEffect(() => {
    const main = mainRef.current;
    if (!main || affichage !== 'repliable') return undefined;
    const cle = (c) => onglet + '|' + (c.firstElementChild?.textContent || '').slice(0, 60);
    const marquer = () => {
      const nouvelles = [];
      main.querySelectorAll('.carte:not([data-repliable])').forEach((c) => {
        const t = c.firstElementChild;
        const titre = t && (t.tagName === 'H2' || (t.classList.contains('titre-ligne') && t.querySelector(':scope > h2')));
        c.setAttribute('data-repliable', titre ? '1' : '0');
        if (!titre) return;
        t.setAttribute('role', 'button');
        t.setAttribute('tabindex', '0');
        nouvelles.push(c);
      });
      if (!nouvelles.length) return;
      const dejaOuverte = main.querySelector('.carte[data-replie="0"]');
      nouvelles.forEach((c, i) => {
        const memo = etatsCartes.current.get(cle(c));
        const ouvert = c.hasAttribute('data-ouvrir') || (memo ?? (!dejaOuverte && i === 0));
        c.setAttribute('data-replie', ouvert ? '0' : '1');
        c.firstElementChild.setAttribute('aria-expanded', String(ouvert));
      });
    };
    const basculer = (ev) => {
      const t = ev.target.closest('.carte[data-repliable="1"] > :first-child');
      if (!t || !main.contains(t)) return;
      if (ev.type === 'keydown' && ev.key !== 'Enter' && ev.key !== ' ') return;
      if (ev.target !== t && ev.target.closest('button, input, select, textarea, label, a, [role="group"]')) return;
      ev.preventDefault();
      const c = t.parentElement;
      const ouvert = c.getAttribute('data-replie') !== '0';
      c.setAttribute('data-replie', ouvert ? '0' : '1');
      t.setAttribute('aria-expanded', String(ouvert));
      etatsCartes.current.set(cle(c), ouvert);
    };
    marquer();
    const obs = new MutationObserver(marquer);
    obs.observe(main, { childList: true, subtree: true });
    main.addEventListener('click', basculer);
    main.addEventListener('keydown', basculer);
    return () => { obs.disconnect(); main.removeEventListener('click', basculer); main.removeEventListener('keydown', basculer); };
  }, [affichage, onglet, aDesDonnees]);
  // Thème enregistré avec le compte : le même sur tous les appareils où l'on se connecte.
  const themeCompte = data?.themes?.[user?.uid];
  useEffect(() => {
    if (themeCompte && THEMES.some(([k]) => k === themeCompte) && themeCompte !== lireTheme()) { setTheme(themeCompte); choisirTheme(themeCompte); }
  }, [themeCompte]); // eslint-disable-line
  // Premier passage depuis cette version : le thème déjà choisi sur cet appareil devient celui du compte.
  useEffect(() => {
    if (aDesDonnees && user?.uid && !themeCompte && themeChoisi()) actions.theme(user.uid, lireTheme());
  }, [aDesDonnees]); // eslint-disable-line
  useEffect(() => { if (aDesDonnees) chargerMois(); }, [aDesDonnees]); // eslint-disable-line
  // Achats Apple Pay envoyés par le raccourci de l'iPhone : rangés en dépense perso de celui qui a payé.
  const dataRef = useRef(data);
  dataRef.current = data;
  const recupererApplePay = async () => {
    const d = dataRef.current;
    if (!d) return;
    try {
      const snap = await getDocs(collection(db, 'foyer', 'principal', 'applepay'));
      if (!snap.docs.length) return;
      const postes = [...new Set(d.expenses.map((x) => x.label).filter(Boolean))];
      const regles = Object.fromEntries(d.regles.map((r) => [r.mot, r.cat]));
      const ajout = achatsApplePay(snap.docs.map((x) => x.data()), (o) => categoriser(o, postes, regles));
      const maj = Object.fromEntries(Object.entries(ajout).map(([k, ops]) => [k, fusionner(d.releves[k]?.ops, ops)]));
      if (Object.keys(maj).length) await actions.releves(maj);
      await Promise.all(snap.docs.map((x) => deleteDoc(doc(db, 'foyer', 'principal', 'applepay', x.id))));
      const nb = Object.values(ajout).reduce((t, o) => t + o.length, 0);
      if (nb) setToast({ texte: `${nb} achat${nb > 1 ? 's' : ''} Apple Pay ajouté${nb > 1 ? 's' : ''}.` });
    } catch { /* règles pas encore à jour, ou hors ligne : on réessaiera */ }
  };
  useEffect(() => {
    if (!aDesDonnees) return undefined;
    recupererApplePay();
    const vu = () => { if (document.visibilityState === 'visible') recupererApplePay(); };
    document.addEventListener('visibilitychange', vu);
    return () => document.removeEventListener('visibilitychange', vu);
  }, [aDesDonnees]); // eslint-disable-line
  useEffect(() => {
    if (!menuOuvert) return undefined;
    const fermer = (ev) => { if (ev.key === 'Escape') setMenuOuvert(false); };
    document.addEventListener('keydown', fermer);
    return () => document.removeEventListener('keydown', fermer);
  }, [menuOuvert]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 6000); return () => clearTimeout(t); }, [toast]);

  if (data === undefined) return <div className="chargement" role="status">Chargement du budget…</div>;
  if (data === null && erreur) {
    return (
      <main className="auth"><div className="auth-carte">
        <h1>Accès refusé</h1>
        <p className="muet">{erreur} Vous êtes connecté avec {user?.email}.</p>
        <button className="btn-noir" onClick={onLogout}>Changer de compte</button>
      </div></main>
    );
  }
  if (data === null) return <Demarrage actions={actions} onLogout={onLogout} />;

  const annee = new Date().getFullYear();
  const s = data.settings;
  const quiCompte = data.profils[user?.uid];
  // Vue simple (par défaut pour Laura) ou complète, retenue avec le compte.
  const vue = data.vues?.[user?.uid] || (quiCompte === 'laura' ? 'simple' : 'complete');
  const detail = vue === 'complete';
  const changerVue = (v) => user?.uid && actions.vue(user.uid, v);
  const b = budget(s, data.expenses, data.savings);
  const e = epargne(data.savings);
  // Rendement après impôts et prélèvements sociaux, utilisé pour les projections.
  const eNet = epargne(data.savings.map((x) => ({ ...x, rate: analyser(x, s.inflation).net * 100 })));
  e.tauxNet = eNet.taux;
  const m = maison(s, b.revenus);
  const o = objectifApport({
    apport: m.apport, epargneTotale: e.total, tauxMoyen: e.tauxNet, projets: data.projects,
    anneeCible: s.houseYear, anneeActuelle: annee, moisActuel: new Date().getMonth() + 1,
  });
  const ctx = { data, s, b, e, m, o, annee, detail, setToast, user, actions, mois, chargerMois };
  ctx.setReglage = (k) => (ev) => actions.reglage(k, ev.target.value);

  // Modification, ajout et suppression (avec annulation) des lignes d'une liste
  ctx.liste = (cle) => ({
    maj: (id, champ) => (ev) => actions.champ(cle, id, champ, ev.target.value),
    ajouter: (ligne) => actions.ajouter(cle, ligne),
    supprimer: (ligne) => {
      actions.supprimer(cle, ligne.id);
      setToast({ texte: `« ${ligne.label || 'Ligne'} » supprimé.`, action: () => actions.restaurer(cle, ligne) });
    },
  });

  // Rappel de clôture : en fin de mois (à partir du 25), ou en début de mois si le mois dernier n'a pas été clôturé.
  const courant = moisCourant();
  const jour = new Date().getDate();
  const clos = new Set((mois || []).map((x) => x.month));
  const aCloturer = mois === null ? null
    : jour >= 25 && !clos.has(courant) ? courant
      : jour <= 7 && mois.length > 0 && !clos.has(moisPrecedent(courant)) ? moisPrecedent(courant) : null;
  const rappel = aCloturer && rappelMasque !== aCloturer ? aCloturer : null;
  // Bilan de l'année : proposé du 15 décembre à la fin janvier.
  const moisNum = new Date().getMonth() + 1;
  const anBilan = moisNum === 12 && jour >= 15 ? annee : moisNum === 1 ? annee - 1 : null;
  const bilanPropose = anBilan && bilanMasque !== String(anBilan) && Object.keys(data.releves).some((k) => k.startsWith(anBilan + '-')) ? anBilan : null;
  ctx.cloturerMois = aCloturer;
  // Mois à clôturer avec la clôture guidée : celui du rappel, sinon le mois dernier s'il n'est pas encore clôturé.
  ctx.moisGuide = mois === null ? null : aCloturer || (!clos.has(moisPrecedent(courant)) ? moisPrecedent(courant) : null);
  // Clôture : garde une photo du budget du mois dans l'historique.
  ctx.cloturer = async (m) => {
    if (clos.has(m) && !window.confirm(`${nomMois(m)} est déjà clôturé. Remplacer par les chiffres actuels ?`)) return false;
    const snap = {
      month: m, createdAt: new Date().toISOString(), createdBy: user?.email || '',
      salaryFlo: n(s.salaryFlo), salaryLaura: n(s.salaryLaura),
      communes: b.communes, partFlo: b.partFlo, partLaura: b.partLaura, persoFlo: b.persoFlo, persoLaura: b.persoLaura,
      total: b.total, epargne: e.total, versements: e.mensuel, versFlo: b.versFlo, versLaura: b.versLaura, reel: depenseReelle(data.releves, m),
      expenses: data.expenses.map((x) => ({ id: x.id, label: x.label, amount: n(x.amount), owner: x.owner })),
    };
    try {
      await setDoc(doc(collection(db, 'foyer', 'principal', 'mois'), m), snap);
      setToast({ texte: `${nomMois(m).replace(/^./, (c) => c.toUpperCase())} est clôturé et gardé dans l'historique.` });
      chargerMois();
      return true;
    } catch { setToast({ texte: "La clôture n'a pas fonctionné. Réessayez." }); return false; }
  };

  resumeRef.current = data.widget?.cle ? { cle: data.widget.cle, resume: resumeWidget({ b, s, e, releves: data.releves, depenses: data.expenses, mois: courant }) } : null;

  const etat = meta.enAttente ? 'enregistrement' : meta.horsCache ? 'ok' : 'horsligne';
  const statut = { ok: 'Synchronisé', enregistrement: 'Enregistrement…', horsligne: 'Hors ligne : enregistré sur cet appareil' }[etat];
  const derniere = auteur?.at && auteur?.by
    ? `Dernière modification : ${auteur.by === user?.email ? 'vous' : auteur.by.split('@')[0]}, ${auteur.at.toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
    : '';

  const qui = data.profils[user?.uid];
  const choixTheme = (ev) => { const t = ev.target.value; setTheme(t); choisirTheme(t); if (user?.uid) actions.theme(user.uid, t); };
  const sectionActive = ONGLETS.find(([k]) => k === onglet);
  const ouvrir = (k) => { setOnglet(k); setMenuOuvert(false); };
  const reglagesCompte = (
    <div className="pile serre reglages-compte">
      <label className="pile serre"><span className="lbl">Thème</span>
        <select className="in" value={theme} onChange={choixTheme}>{THEMES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </label>
      <label className="pile serre"><span className="lbl">Vue</span>
        <select className="in" value={vue} onChange={(ev) => changerVue(ev.target.value)}>
          <option value="simple">Simple : l'essentiel</option><option value="complete">Complète : tous les détails</option>
        </select>
      </label>
      <label className="pile serre"><span className="lbl">Présentation</span>
        <select className="in" value={affichage} onChange={(ev) => user?.uid && actions.affichage(user.uid, ev.target.value)}>
          <option value="repliable">Cartes repliables</option><option value="classique">Classique (tout ouvert)</option>
        </select>
      </label>
      <Notifications data={data} user={user} qui={qui} actions={actions} setToast={setToast} />
      <WidgetIphone data={data} actions={actions} setToast={setToast} refus={widgetRefus} />
      <span className="petit muet compte-mail">{user?.email}</span>
      {derniere && <span className="petit muet">{derniere}</span>}
      <button className="btn-blanc" onClick={onLogout}>Déconnexion</button>
    </div>
  );

  return (
    <div className="appli">
      <div className="page">
        <header className="entete">
          <div className="pile serre">
            <div className="surtitre">
              {new Date().toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}
              <span className={'pastille ' + etat} title={statut} aria-label={statut} role="status" />
            </div>
            <h1>{onglet === 'accueil' ? (qui ? `Bonjour ${PROPRIOS[qui]}` : 'Budget du foyer') : sectionActive[1]}</h1>
            {!detail && onglet !== 'accueil' && <button className="pastille-vue" onClick={() => changerVue('complete')}>Vue simple · Tout afficher</button>}
          </div>
          <button className={'menu-haut' + (!MENU_MOBILE.includes(onglet) ? ' actif' : '')} aria-label="Autres sections et réglages" aria-expanded={menuOuvert} onClick={() => setMenuOuvert(true)}>
            <Icone d={MENU} taille={22} />
          </button>
          <nav className="segments" aria-label="Sections">
            {ONGLETS.filter(([k]) => BARRE.includes(k)).map(([k, label]) => (
              <button key={k} className={onglet === k ? 'actif' : ''} aria-current={onglet === k ? 'page' : undefined} onClick={() => ouvrir(k)}>{label}</button>
            ))}
            <button className={!BARRE.includes(onglet) ? 'actif' : ''} aria-expanded={menuOuvert} onClick={() => setMenuOuvert(!menuOuvert)}>
              {!BARRE.includes(onglet) ? sectionActive[1] : 'Plus'} <span aria-hidden="true">▾</span>
            </button>
          </nav>
        </header>

        {erreur && <p className="bandeau erreur" role="alert">{erreur}</p>}
        {user?.uid && !qui && (
          <div className="bandeau rappel" role="status">
            <span>Qui utilise ce compte ? L'appli prendra votre thème : radiothérapie pour Flo, cabinet dentaire pour Laura.</span>
            <span className="rappel-actions">
              {[['flo', 'Je suis Flo'], ['laura', 'Je suis Laura']].map(([k, v]) => (
                <button key={k} className="btn-noir" onClick={() => { actions.profil(user.uid, k); setTheme(THEME_DE[k]); choisirTheme(THEME_DE[k]); actions.theme(user.uid, THEME_DE[k]); }}>{v}</button>
              ))}
            </span>
          </div>
        )}
        {rappel && onglet === 'accueil' && (
          <div className="bandeau rappel" role="status">
            <span>Pensez à clôturer <b>{nomMois(rappel)}</b> pour le garder dans l'historique.</span>
            <span className="rappel-actions">
              <button className="btn-noir" onClick={() => setOnglet('releves')}>Clôturer maintenant</button>
              <button className="lien" onClick={() => { localStorage.setItem('budget-rappel', rappel); setRappelMasque(rappel); }}>Plus tard</button>
            </span>
          </div>
        )}

        {bilanPropose && !rappel && onglet === 'accueil' && (
          <div className="bandeau rappel bandeau-bilan" role="status">
            <span>Votre <b>bilan {bilanPropose}</b> est prêt : où est passé l'argent, les plus grosses hausses et ce que chacun a épargné.</span>
            <span className="rappel-actions">
              <button className="btn-noir" onClick={() => { sessionStorage.setItem('budget-vers-bilan', '1'); setOnglet('historique'); }}>Voir le bilan</button>
              <button className="lien" onClick={() => { localStorage.setItem('budget-bilan', String(bilanPropose)); setBilanMasque(String(bilanPropose)); }}>Plus tard</button>
            </span>
          </div>
        )}

        <main ref={mainRef} className={'mode-' + affichage}>
          {onglet === 'accueil' && <Accueil {...ctx} setOnglet={setOnglet} />}
          {onglet === 'budget' && <Budget {...ctx} />}
          {onglet === 'epargne' && <Epargne {...ctx} />}
          {onglet === 'maison' && <Maison {...ctx} />}
          {onglet === 'projets' && <Projets {...ctx} />}
          {onglet === 'revenus' && <Revenus {...ctx} />}
          {onglet === 'releves' && <Releves {...ctx} />}
          {onglet === 'historique' && <Historique {...ctx} />}
        </main>
      </div>

      <nav className="barre-bas" aria-label="Sections principales">
        {MENU_MOBILE.map((k) => ONGLETS.find((x) => x[0] === k)).map(([k, label, ic]) => (
          <button key={k} className={'onglet-bas' + (k === 'accueil' ? ' centre' : '') + (onglet === k ? ' actif' : '')} aria-current={onglet === k ? 'page' : undefined} onClick={() => { vibrer(); ouvrir(k); }}>
            <Icone d={ic} /><span className="nav-texte">{label}</span>
          </button>
        ))}
      </nav>
      {menuOuvert && (
        <div className="feuille-fond" onClick={() => setMenuOuvert(false)}>
          <div className="feuille" role="dialog" aria-label="Autres sections" onClick={(ev) => ev.stopPropagation()}>
            <div className="liste-menu">
              {ONGLETS.map(([k, label, ic]) => (
                <button key={k} className={'ligne-menu' + (onglet === k ? ' actif' : '') + (BARRE.includes(k) ? ' dans-barre' : '') + (MENU_MOBILE.includes(k) ? ' dans-bas' : '')} onClick={() => ouvrir(k)}>
                  <Icone d={ic} /><span className="pile"><b>{label}</b><span className="petit muet">{SECTIONS[k].aide}</span></span>
                </button>
              ))}
            </div>
            {reglagesCompte}
          </div>
        </div>
      )}

      {toast && (
        <div className="toast" role="status">
          <span>{toast.texte}</span>
          {toast.action && <button onClick={() => { toast.action(); setToast(null); }}>Annuler</button>}
        </div>
      )}
    </div>
  );
}

/* ---------- Notifications sur ce téléphone (Firebase Cloud Messaging) ---------- */
const hacher = (t) => 'd' + Array.from(t).reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);
function Notifications({ data, user, qui, actions, setToast }) {
  const [cle, setCle] = useState(() => localStorage.getItem('budget-notifs') || '');
  const [occupe, setOccupe] = useState(false);
  const actif = Boolean(cle && data.appareils[cle]);
  const activer = async () => {
    setOccupe(true);
    try {
      const iphone = /iphone|ipad/i.test(navigator.userAgent);
      if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
        throw new Error(iphone
          ? "Sur iPhone, ajoutez d'abord l'appli à l'écran d'accueil (bouton Partager, puis « Sur l'écran d'accueil »), puis ouvrez-la depuis son icône et réessayez."
          : 'Ce navigateur ne permet pas les notifications.');
      }
      if (await Notification.requestPermission() !== 'granted') throw new Error('Notifications refusées. Autorisez-les dans les réglages du navigateur pour ce site.');
      const reg = await navigator.serviceWorker.ready;
      const { getMessaging, getToken, isSupported } = await import('firebase/messaging');
      if (!(await isSupported())) throw new Error('Ce navigateur ne permet pas les notifications.');
      const { app } = await import('./firebase.js');
      const jeton = await getToken(getMessaging(app), { serviceWorkerRegistration: reg });
      const h = hacher(jeton);
      await actions.notifAppareil(h, { jeton, uid: user?.uid || '', qui: qui || '', le: new Date().toISOString(), appareil: iphone ? 'iPhone' : /android/i.test(navigator.userAgent) ? 'Android' : 'Ordinateur' });
      localStorage.setItem('budget-notifs', h);
      setCle(h);
      reg.showNotification('Budget du foyer', { body: 'Les notifications sont activées sur cet appareil.', icon: 'icone-192.png' });
    } catch (err) { setToast({ texte: err.message || "Impossible d'activer les notifications." }); }
    setOccupe(false);
  };
  const desactiver = async () => {
    await actions.notifAppareil(cle, null);
    localStorage.removeItem('budget-notifs');
    setCle('');
  };
  return (
    <div className="pile serre">
      <span className="lbl">Notifications</span>
      {actif
        ? <span className="titre-ligne"><span className="petit">Activées sur cet appareil</span><button className="lien" onClick={desactiver}>Désactiver</button></span>
        : <button className="btn-blanc" onClick={activer} disabled={occupe}>{occupe ? 'Activation…' : 'Activer sur cet appareil'}</button>}
      <span className="petit muet">Rappel de clôture, alerte quand un poste atteint 80 % de son budget en cours de mois, dépassements et bilan de l'année.</span>
    </div>
  );
}

/* ---------- Widget iPhone (app Scriptable) ---------- */
function WidgetIphone({ data, actions, setToast, refus }) {
  const cle = data.widget?.cle;
  const [ouvert, setOuvert] = useState(false);
  const copier = async () => {
    try {
      await navigator.clipboard.writeText(scriptWidget(cle));
      setToast({ texte: 'Script copié. Collez-le dans un nouveau script de Scriptable.' });
    } catch { setToast({ texte: 'Copie impossible ici. Réessayez depuis Safari ou l\'appli installée.' }); }
  };
  const preparer = () => { actions.widgetCle(nouvelleCle()); setOuvert(true); };
  const changer = async () => {
    if (!window.confirm('Créer une nouvelle clé ? Les widgets déjà installés ne se mettront plus à jour : il faudra recopier le script sur chaque iPhone.')) return;
    try { await deleteDoc(doc(db, 'foyer', 'principal', 'widget', cle)); } catch { /* rien */ }
    actions.widgetCle(nouvelleCle());
  };
  return (
    <div className="pile serre widget-iphone">
      <span className="lbl">Widget iPhone</span>
      {!cle ? (
        <>
          <button className="btn-blanc" onClick={preparer}>Préparer le widget</button>
          <span className="petit muet">Le reste à vivre de Flo et de Laura sur l'écran d'accueil, avec l'app gratuite Scriptable.</span>
        </>
      ) : (
        <>
          <button className="btn-blanc" onClick={copier}>Copier le script du widget</button>
          {refus && <span className="petit c-rouge">Le résumé ne peut pas encore être envoyé : il manque la règle « widget » dans Firestore (voir le message de Claude).</span>}
          <button className="lien" aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)}>{ouvert ? 'Masquer les étapes' : 'Comment l\'installer ?'}</button>
          {ouvert && (
            <ol className="etapes-widget petit">
              <li>Installez <b>Scriptable</b> depuis l'App Store (gratuit).</li>
              <li>Touchez « Copier le script du widget » ci-dessus.</li>
              <li>Dans Scriptable, touchez <b>+</b>, collez, puis nommez le script « Budget ».</li>
              <li>Sur l'écran d'accueil : appui long, <b>+</b>, Scriptable, taille moyenne, Ajouter.</li>
              <li>Appui long sur le widget, « Modifier le widget », Script : <b>Budget</b>.</li>
            </ol>
          )}
          <span className="petit muet">Le widget se met à jour environ toutes les 30 minutes, avec les chiffres de la dernière ouverture de l'appli.</span>
          <button className="lien petit" onClick={changer}>Changer la clé du widget</button>
        </>
      )}
    </div>
  );
}

/* ---------- Accueil : l'essentiel ---------- */
// Définie hors d'Accueil : sinon React la recrée à chaque synchronisation et les chiffres repartent de zéro.
function CarteAccueil({ ouvrir, titre, valeur, nombre, format, apres, sous, barre, couleurBarre, alerte, large, point }) {
  return (
    <button className={'carte grande-carte' + (large ? ' large' : '')} onClick={() => { vibrer(); ouvrir(); }}>
      <span className="lbl-carte">{point && <span className={'point ' + point} />}{titre}</span>
      <span className="chiffre">{nombre != null ? <Compteur valeur={nombre} format={format} /> : valeur}{apres && <span className="apres"> {apres}</span>}</span>
      {barre != null && <span className="barre-prog"><span style={{ width: Math.max(0, Math.min(100, barre * 100)) + '%', ...(couleurBarre ? { background: couleurBarre } : {}) }} /></span>}
      {sous && <span className="sous">{sous}</span>}
      {alerte && <span className="alerte-carte">{alerte} ›</span>}
    </button>
  );
}

function Accueil({ s, b, e, m, o, data, setOnglet }) {
  // Les relevés sont importés en fin de mois : l'accueil montre le mois qui vient de se terminer.
  const moisDernier = moisPrecedent(moisCourant());
  const ops = opsDuMois(data.releves, moisDernier);
  const comp = ops.length ? reelContrePrevu(ops, data.expenses) : [];
  const reel = comp.reduce((t, x) => t + x.reel, 0);
  const depasse = comp.filter((x) => x.depasse);
  const plafonds = data.savings.map((x) => ({ x, a: analyser(x, s.inflation) })).filter(({ a }) => a.plafond?.atteint);
  const nomDernier = nomMois(moisDernier).split(' ')[0];
  const pctReste = (r, sal) => (sal > 0 ? Math.round((r / sal) * 100) : 0);

  return (
    <div className="cartes">
      <CarteAccueil ouvrir={() => setOnglet('epargne')} large titre="Épargne totale" nombre={e.total} sous={`+ ${euros(e.mensuel)} par mois`}
        alerte={plafonds.length ? `${plafonds[0].x.label} a atteint son plafond` : null} />
      {ops.length ? (
        <CarteAccueil ouvrir={() => setOnglet('releves')} large titre={`Dépenses de ${nomDernier}`} nombre={reel} apres={`/ ${euros(b.total)} prévus`}
          barre={b.total > 0 ? reel / b.total : 0} couleurBarre={reel > b.total ? 'var(--rouge)' : null}
          alerte={depasse.length ? `${depasse.length} poste${depasse.length > 1 ? 's' : ''} au-dessus du budget` : null}
          sous={depasse.length ? null : 'Tous les postes sont dans le budget'} />
      ) : (
        <CarteAccueil ouvrir={() => setOnglet('releves')} large titre={`Dépenses de ${nomDernier}`} valeur="—" apres={`/ ${euros(b.total)} prévus`}
          sous={`Importez le relevé de ${nomDernier} pour voir ce qui a été dépensé`} />
      )}
      <CarteAccueil ouvrir={() => setOnglet('maison')} large titre="Financement de la maison" nombre={o.pct} format={(v) => Math.round(v) + ' %'} apres="de l'apport" barre={o.pct / 100}
        sous={`${euros(o.besoin)} à mettre de côté par mois`} alerte={m.trop ? `Endettement de ${pct(m.endettement)} : au-dessus de 35 %` : null} />
      <CarteAccueil ouvrir={() => setOnglet('budget')} point="flo" titre="Reste à vivre de Flo" nombre={b.resteFlo} barre={n(s.salaryFlo) > 0 ? b.resteFlo / n(s.salaryFlo) : 0} couleurBarre="var(--flo)" sous={`${pctReste(b.resteFlo, n(s.salaryFlo))} % du salaire`} />
      <CarteAccueil ouvrir={() => setOnglet('budget')} point="laura" titre="Reste à vivre de Laura" nombre={b.resteLaura} barre={n(s.salaryLaura) > 0 ? b.resteLaura / n(s.salaryLaura) : 0} couleurBarre="var(--laura)" sous={`${pctReste(b.resteLaura, n(s.salaryLaura))} % du salaire`} />
    </div>
  );
}

function Kpi({ titre, valeur, sous, couleur, sombre }) {
  return (
    <div className={'carte kpi' + (sombre ? ' sombre' : '')}>
      <div className="lbl">{titre}</div>
      <div className="grand" style={couleur ? { color: couleur } : undefined}>{typeof valeur === 'number' ? <Compteur valeur={valeur} /> : valeur}</div>
      <div className="petit muet">{sous}</div>
    </div>
  );
}

/**
 * Champ de saisie fluide : la valeur tapée reste dans le champ et n'est envoyée qu'après une courte pause
 * (ou en quittant le champ). Évite de tout recalculer et synchroniser à chaque lettre, ce qui saccadait sur téléphone.
 */
/** 500000 -> « 500 000 », 3.9 -> « 3,9 » ; les années et les saisies incomplètes restent telles quelles. */
const nombreLisible = (v, annee) => {
  const t = String(v ?? '');
  if (annee || !/^-?\d+(\.\d+)?$/.test(t)) return t;
  return Number(t).toLocaleString('fr-FR', { maximumFractionDigits: 6 });
};
function Saisie({ value, onChange, ...p }) {
  const [local, setLocal] = useState(value ?? '');
  const focus = useRef(false);
  const minuteur = useRef(null);
  const enAttente = useRef(null);
  useEffect(() => { if (!focus.current && enAttente.current == null) setLocal(value ?? ''); }, [value]);
  const envoyer = () => {
    clearTimeout(minuteur.current);
    if (enAttente.current == null) return;
    const v = enAttente.current;
    enAttente.current = null;
    onChange({ target: { value: v } });
  };
  useEffect(() => () => envoyer(), []); // eslint-disable-line
  // Nombres : champ texte avec clavier numérique, pour accepter la virgule et montrer « 500 000 » hors saisie.
  const nombre = p.type === 'number';
  const [actif, setActif] = useState(false);
  // Le texte affiché change en entrant dans le champ : on le sélectionne, taper remplace alors le montant.
  const champ = useRef(null);
  useLayoutEffect(() => { if (actif && nombre) champ.current?.select(); }, [actif, nombre]);
  const affiche = !nombre ? local : actif ? String(local).replace('.', ',') : nombreLisible(local, Number(p.max) === 2100);
  const props = nombre ? { ...p, type: 'text', inputMode: p.inputMode || 'decimal', autoComplete: 'off', min: undefined, max: undefined, step: undefined } : p;
  return (
    <input {...props} ref={champ} value={affiche}
      onFocus={() => { focus.current = true; setActif(true); }}
      onBlur={() => { focus.current = false; setActif(false); envoyer(); }}
      onChange={(ev) => {
        let v = ev.target.value;
        if (nombre) {
          v = v.replace(/[\s\u00a0\u202f€%]/g, '').replace(',', '.');
          if (!/^-?\d*\.?\d*$/.test(v) || (v.startsWith('-') && p.min != null)) return;
        }
        setLocal(v);
        enAttente.current = v;
        clearTimeout(minuteur.current);
        minuteur.current = setTimeout(envoyer, 600);
      }} />
  );
}

function Champ({ id, label, ...p }) {
  return (
    <div className="pile serre">
      <label htmlFor={id} className="lbl">{label}</label>
      <Saisie id={id} className="in" {...p} />
    </div>
  );
}

function SelectProprio({ value, onChange, label }) {
  return (
    <select className={'in proprio ' + value} aria-label={label} value={value} onChange={onChange}>
      {Object.entries(PROPRIOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
    </select>
  );
}

function BoutonSuppr({ label, onClick }) {
  return <button className="suppr" aria-label={'Supprimer ' + label} onClick={onClick}><Icone d={POUBELLE} taille={18} /></button>;
}

/* ---------- Budget ---------- */
function Budget({ data, s, b, detail, setReglage, liste }) {
  const [filtre, setFiltre] = useState('tout');
  const L = liste('expenses');
  const lignes = filtre === 'tout' ? data.expenses : data.expenses.filter((x) => x.owner === filtre);
  const tot = lignes.reduce((a, x) => { const p = partage(x.amount, x.owner, b.rf); return { m: a.m + n(x.amount), f: a.f + p.flo, l: a.l + p.laura }; }, { m: 0, f: 0, l: 0 });
  const communes = data.expenses.filter((x) => x.owner === 'commun').sort((a, c) => n(c.amount) - n(a.amount));
  const reste = communes.slice(5).reduce((a, x) => a + n(x.amount), 0);
  const barres = communes.slice(0, 5).map((x) => ({ label: x.label, v: n(x.amount) })).concat(reste > 0 ? [{ label: 'Autres', v: reste }] : []);
  const max = Math.max(1, ...barres.map((x) => x.v));
  // Réel du mois dernier (relevés importés) face au prévu, pour la barre sous chaque dépense.
  const moisDernier = moisPrecedent(moisCourant());
  const [aReel, reelDe] = useMemo(() => {
    const ops = opsDuMois(data.releves, moisDernier), r = {};
    if (ops.length) for (const x of reelContrePrevu(ops, data.expenses)) r[x.categorie] = x.reel;
    return [ops.length > 0, r];
  }, [data.releves, data.expenses, moisDernier]);

  return (
    <div className="pile large">
      <div className="grille2">
        <div className="carte"><Champ id="sal-flo" label="Salaire net de Flo (€/mois)" type="number" min="0" inputMode="decimal" value={s.salaryFlo} onChange={setReglage('salaryFlo')} /></div>
        <div className="carte"><Champ id="sal-laura" label="Salaire net de Laura (€/mois)" type="number" min="0" inputMode="decimal" value={s.salaryLaura} onChange={setReglage('salaryLaura')} /></div>
      </div>

      <div className="carte">
        <div className="titre-ligne"><h2>Qui paie quoi ce mois-ci</h2><span className="petit muet">En 50/50, chacun paierait {euros(b.communes / 2)}</span></div>
        <div className="partage-noms">
          <span className="c-flo"><b>Flo</b> {euros(b.partFlo)}</span>
          <span className="c-laura"><b>Laura</b> {euros(b.partLaura)}</span>
        </div>
        <div className="partage" role="img" aria-label={`Flo paie ${euros(b.partFlo)}, Laura paie ${euros(b.partLaura)}`}>
          <div className="part flo" style={{ width: b.rf * 100 + '%' }}>{Math.round(b.rf * 100)} %</div>
          <div className="part laura">{100 - Math.round(b.rf * 100)} %</div>
        </div>
        <div className="grille2">
          <Personne nom="Flo" cls="flo" part={b.partFlo} perso={b.persoFlo} vers={b.versFlo} reste={b.resteFlo} salaire={n(s.salaryFlo)} />
          <Personne nom="Laura" cls="laura" part={b.partLaura} perso={b.persoLaura} vers={b.versLaura} reste={b.resteLaura} salaire={n(s.salaryLaura)} />
        </div>
      </div>

      <div className="deux-col">
        <div className="carte principal">
          <div className="titre-ligne">
            <h2>Dépenses du mois</h2>
            <div className="segment petit-seg" role="group" aria-label="Filtrer les dépenses">
              {[['tout', 'Toutes'], ['commun', 'Communes'], ['flo', 'Flo'], ['laura', 'Laura']].map(([k, v]) => (
                <button key={k} aria-pressed={filtre === k} onClick={() => setFiltre(k)}>{v}</button>
              ))}
            </div>
          </div>
          <p className="petit muet">« Pour qui » décide du partage : Commun = au prorata des salaires, Flo ou Laura = payé à 100 % par la personne.</p>
          <div className="tableau t-depenses" style={{ '--cols': '2.2fr 0.9fr 1.2fr 0.8fr 0.8fr 44px' }}>
            <div className="ligne tete"><span>Dépense</span><span className="d">Montant</span><span>Pour qui</span><span className="d c-flo">Flo</span><span className="d c-laura">Laura</span><span /></div>
            {lignes.map((x) => {
              const p = partage(x.amount, x.owner, b.rf);
              return (
                <div className={'ligne' + (aReel ? ' avec-prog' : '')} key={x.id}>
                  <span className="avec-ico"><IconeCat label={x.label} /><Saisie className="in cellule" aria-label="Nom de la dépense" value={x.label} maxLength={120} onChange={L.maj(x.id, 'label')} /></span>
                  <label className="mobile-lbl"><span>Montant</span><Saisie className="in cellule d gras" type="number" min="0" inputMode="decimal" aria-label="Montant en euros" value={x.amount} onChange={L.maj(x.id, 'amount')} /></label>
                  <SelectProprio label="Pour qui" value={x.owner} onChange={L.maj(x.id, 'owner')} />
                  <span className="d c-flo" data-lbl="Flo">{p.flo ? euros(p.flo) : <span className="muet">–</span>}</span>
                  <span className="d c-laura" data-lbl="Laura">{p.laura ? euros(p.laura) : <span className="muet">–</span>}</span>
                  <BoutonSuppr label={x.label} onClick={() => L.supprimer(x)} />
                  {aReel && (() => {
                    const r = reelDe[x.label] || 0;
                    if (!r) return null;
                    // Même nom pour Flo et Laura (essence, téléphone…) : les relevés donnent un total, comparé à la somme prévue.
                    const jumelles = data.expenses.filter((y) => y.label === x.label);
                    const prevu = jumelles.reduce((t, y) => t + n(y.amount), 0), k = prevu > 0 ? r / prevu : r > 0 ? 1 : 0;
                    return (
                      <div className="prog-ligne" title={`${nomMois(moisDernier)} : ${euros(r)} dépensés sur ${euros(prevu)} prévus`}>
                        <div className="jauge fine"><div style={{ width: Math.min(100, k * 100) + '%', background: r > prevu ? 'var(--rouge)' : 'var(--vert)' }} /></div>
                        <span className={'petit ' + (r > prevu ? 'c-rouge gras' : 'muet')}>{euros(r)}{jumelles.length > 1 ? ' au total' : ''} en {nomMois(moisDernier).split(' ')[0]}</span>
                      </div>
                    );
                  })()}
                </div>
              );
            })}
            <div className="ligne pied"><span>Total</span><span className="d">{euros(tot.m)}</span><span /><span className="d c-flo">{euros(tot.f)}</span><span className="d c-laura">{euros(tot.l)}</span><span /></div>
          </div>
          <button className="ajout" onClick={() => L.ajouter({ label: 'Nouvelle dépense', amount: 0, owner: filtre === 'tout' ? 'commun' : filtre })}>+ Ajouter une dépense</button>
        </div>

        {detail && (
          <div className="pile large lateral">
            <div className="carte">
              <h2>Où va l'argent commun</h2>
              {barres.map((x) => (
                <div className="barre-ligne" key={x.label}>
                  <div className="titre-ligne petit"><span className="avec-ico"><IconeCat label={x.label} cle={x.label === 'Autres' ? 'autre' : undefined} />{x.label}</span><span className="muet">{euros(x.v)} · {b.communes > 0 ? Math.round((x.v / b.communes) * 100) : 0} %</span></div>
                  <div className="jauge"><div style={{ width: (x.v / max) * 100 + '%', background: 'var(--encre)' }} /></div>
                </div>
              ))}
            </div>
            <div className="carte">
              <h2>Commun ou perso</h2>
              <Anneau parts={[[b.communes, 'var(--encre)', 'Commun'], [b.persoFlo, 'var(--flo)', 'Perso Flo'], [b.persoLaura, 'var(--laura)', 'Perso Laura']]} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Personne({ nom, cls, part, perso, vers, reste, salaire }) {
  const p = salaire > 0 ? Math.max(0, Math.min(100, (reste / salaire) * 100)) : 0;
  return (
    <div className="personne">
      <div className="nom"><span className={'point ' + cls} />{nom}</div>
      <div className="titre-ligne petit"><span>Part des dépenses communes</span><b>{euros(part)}</b></div>
      <div className="titre-ligne petit"><span>Dépenses perso</span><b>{euros(perso)}</b></div>
      <div className="titre-ligne petit"><span>Versements épargne</span><b>{euros(vers)}</b></div>
      <div className="titre-ligne reste"><span>Reste à vivre</span><span className={'grand c-' + cls}><Compteur valeur={reste} /></span></div>
      <div className="jauge"><div className={'fond-' + cls} style={{ width: p + '%' }} /></div>
      <div className="petit muet">{Math.round(p)} % du salaire disponible</div>
    </div>
  );
}

function Anneau({ parts }) {
  const total = parts.reduce((a, p) => a + Math.max(0, p[0]), 0) || 1;
  const R = 54, C = 2 * Math.PI * R;
  let acc = 0;
  return (
    <div className="anneau">
      <svg viewBox="0 0 140 140" width="140" height="140" role="img" aria-label={parts.map((p) => `${p[2]} ${euros(p[0])}`).join(', ')}>
        <circle cx="70" cy="70" r={R} fill="none" stroke="var(--gris)" strokeWidth="20" />
        {parts.map(([v, c, l]) => {
          const len = (Math.max(0, v) / total) * C;
          const el = <circle key={l} cx="70" cy="70" r={R} fill="none" stroke={c} strokeWidth="20" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-acc} transform="rotate(-90 70 70)" />;
          acc += len;
          return el;
        })}
      </svg>
      <ul className="legende">
        {parts.map(([v, c, l]) => <li key={l}><span className="carre" style={{ background: c }} />{l}<b>{euros(v)}</b><span className="muet">{Math.round((Math.max(0, v) / total) * 100)} %</span></li>)}
      </ul>
    </div>
  );
}

/* ---------- Épargne ---------- */
function Epargne({ data, s, e, m, o, detail, liste, actions, setReglage, setToast }) { // eslint-disable-line
  const L = liste('savings');
  const cartes = [['flo', 'Épargne de Flo', 'var(--flo)', 'c-flo'], ['laura', 'Épargne de Laura', 'var(--laura)', 'c-laura'], ['commun', 'Épargne commune', 'var(--vert)', 'c-vert']]
    .filter(([k]) => k !== 'commun' || data.savings.some((x) => (x.owner || 'commun') === 'commun'));
  const infos = data.savings.map((x) => ({ x, a: analyser(x, s.inflation) }));
  const choisirType = (x) => (ev) => {
    const t = ev.target.value;
    actions.champ('savings', x.id, 'type', t);
    if (!n(x.rate) && TYPES[t].taux) actions.champ('savings', x.id, 'rate', TYPES[t].taux);
  };
  const [edition, setEdition] = useState(null);
  const reelMoyen = (1 + e.tauxNet) / (1 + n(s.inflation) / 100) - 1;
  return (
    <div className="pile large">
      <div className="grille3">
        {cartes.map(([k, t, c, cls]) => {
          const x = e.parProprio[k];
          const part = e.total > 0 ? (x.total / e.total) * 100 : 0;
          return (
            <div className="carte kpi" key={k}>
              <div className="lbl">{t}</div>
              <div className={'grand ' + cls}><Compteur valeur={x.total} /></div>
              <div className="petit muet">{Math.round(part)} % de l'épargne · {`+\u00a0${euros(x.mensuel)}/mois`}</div>
              <div className="jauge"><div style={{ width: part + '%', background: c }} /></div>
            </div>
          );
        })}
      </div>
      <ObjectifsEpargne data={data} s={s} e={e} m={m} o={o} liste={liste} />
      <div className="carte">
        <div className="titre-ligne"><h2>Ce qu'on met de côté chaque mois</h2><span className="petit muet">{euros(e.mensuel)} par mois au total</span></div>
        <p className="petit muet">Le versement mensuel de chaque placement. Il sert à toutes les projections : maison, projets, épargne sur 10 ans.</p>
        {['flo', 'laura', 'commun'].map((k) => {
          const lignes = data.savings.filter((x) => (x.owner || 'commun') === k);
          if (!lignes.length) return null;
          return (
            <div className="pile serre versements" key={k}>
              <div className="titre-ligne"><b className={k === 'commun' ? '' : 'c-' + k}>{k === 'commun' ? 'En commun' : PROPRIOS[k]}</b><span className="petit muet">{euros(e.parProprio[k].mensuel)} par mois</span></div>
              {lignes.map((x) => (
                <label className="ligne-versement" key={x.id}>
                  <span>{x.label || 'Placement'}</span>
                  <span className="champ-euros"><Saisie className="in d" type="number" min="0" step="10" inputMode="decimal" aria-label={'Versement mensuel sur ' + (x.label || 'le placement')} value={x.monthly} onChange={L.maj(x.id, 'monthly')} /><span className="muet">€/mois</span></span>
                </label>
              ))}
            </div>
          );
        })}
      </div>
      <div className="carte">
        <div className="titre-ligne"><h2>Épargne et placements</h2><span className="petit muet">Rendement moyen {pct(e.taux, 2)} brut, {pct(e.tauxNet, 2)} net</span></div>
        {data.exampleSavings && <p className="bandeau info">Montants d'exemple, remplacez-les par les vôtres.</p>}
        <p className="petit muet">Choisissez le type de chaque placement : l'appli connaît son plafond et sa fiscalité. Le PEA et le compte-titres n'ont pas de taux garanti, le taux est une hypothèse.</p>
        <div className="placements">
          {infos.map(({ x, a }) => {
            const ouvert = edition === x.id;
            return (
              <div className={'placement' + (ouvert ? ' ouvert' : '')} key={x.id}>
                <div className="placement-tete">
                  <IconeCat type={a.type} />
                  <div className="placement-nom">
                    <b>{x.label || 'Placement'}</b>
                    <span className="petit muet">{a.nomType !== x.label ? a.nomType + ' · ' : ''}{PROPRIOS[x.owner || 'commun']}</span>
                  </div>
                  <div className="placement-solde">
                    <span className="gras">{euros(n(x.balance))}</span>
                    <span className="petit muet">{pct(a.brut, 2)}{n(x.monthly) > 0 ? ` · + ${euros(n(x.monthly))}/mois` : ''}</span>
                  </div>
                  <button className="btn-blanc petit-btn btn-modif" aria-expanded={ouvert} aria-label={(ouvert ? 'Terminer la modification de ' : 'Modifier ') + (x.label || 'ce placement')} onClick={() => { vibrer(); setEdition(ouvert ? null : x.id); }}>
                    <Icone d={ouvert ? 'M5 12l5 5L20 7' : 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4'} taille={15} /><span>{ouvert ? 'OK' : 'Modifier'}</span>
                  </button>
                </div>
                {detail && !ouvert && (
                  <div className="placement-infos petit">
                    <span>Net <b>{pct(a.net, 2)}</b></span>
                    <span>Après inflation <b className={a.reel < 0 ? 'c-rouge' : 'c-vert'}>{pct(a.reel, 2)}</b></span>
                  </div>
                )}
                {a.plafond && !ouvert && (
                  <div className="placement-plafond">
                    <div className="jauge fine"><div style={{ width: a.plafond.pct + '%', background: a.plafond.atteint ? 'var(--rouge)' : 'var(--vert)' }} /></div>
                    <span className="petit muet">{Math.round(a.plafond.pct)} % du plafond ({euros(a.plafond.montant)})</span>
                  </div>
                )}
                {ouvert && (
                  <div className="placement-form">
                    <label><span>Nom</span><Saisie className="in" value={x.label} maxLength={120} onChange={L.maj(x.id, 'label')} /></label>
                    <label><span>Type</span>
                      <select className="in" value={a.type} onChange={choisirType(x)}>
                        {Object.entries(TYPES).map(([k, t]) => <option key={k} value={k}>{t.nom}</option>)}
                      </select>
                    </label>
                    <label><span>À qui</span>
                      <select className="in" value={x.owner || 'commun'} onChange={L.maj(x.id, 'owner')}>
                        {Object.entries(PROPRIOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    </label>
                    <label><span>Solde (€)</span><Saisie className="in" type="number" min="0" inputMode="decimal" value={x.balance} onChange={L.maj(x.id, 'balance')} /></label>
                    <label><span>Taux brut (%)</span><Saisie className="in" type="number" min="0" step="0.1" inputMode="decimal" value={x.rate} onChange={L.maj(x.id, 'rate')} /></label>
                    <label><span>Versé par mois (€)</span><Saisie className="in" type="number" min="0" inputMode="decimal" value={x.monthly} onChange={L.maj(x.id, 'monthly')} /></label>
                    <button className="btn-blanc c-rouge supprimer-placement" onClick={() => { setEdition(null); L.supprimer(x); }}>Supprimer ce placement</button>
                  </div>
                )}
              </div>
            );
          })}
          <div className="placement total">
            <div className="placement-tete">
              <span className="ico-cat" aria-hidden="true"><Icone d={ICONES.epargne} taille={16} /></span>
              <div className="placement-nom"><b>Total</b>{detail && <span className="petit muet">Net {pct(e.tauxNet, 2)} · après inflation <span className={reelMoyen < 0 ? 'c-rouge' : 'c-vert'}>{pct(reelMoyen, 2)}</span></span>}</div>
              <div className="placement-solde"><span className="gras">{euros(e.total)}</span><span className="petit muet">{pct(e.taux, 2)} · + {euros(e.mensuel)}/mois</span></div>
            </div>
          </div>
        </div>
        <button className="ajout" onClick={() => setEdition(L.ajouter({ label: 'Nouveau placement', type: 'livretA', owner: 'commun', balance: 0, rate: TYPES.livretA.taux, monthly: 0 }))}>+ Ajouter un placement</button>
      </div>

      <PortefeuillePEA data={data} actions={actions} qui="flo" setToast={setToast} />
      <PortefeuillePEA data={data} actions={actions} qui="laura" setToast={setToast} />

      <div className="deux-col">
        <div className="carte principal">
          <h2>Plafonds</h2>
          <p className="petit muet">Au-delà du plafond, la banque refuse les versements (les intérêts, eux, continuent de s'ajouter).</p>
          {infos.filter(({ a }) => a.plafond).length === 0 && <p className="muet">Aucun placement plafonné.</p>}
          {infos.filter(({ a }) => a.plafond).map(({ x, a }) => (
            <div className="barre-ligne" key={x.id}>
              <div className="titre-ligne petit">
                <span><b>{x.label}</b> <span className="muet">· {PROPRIOS[x.owner]}</span></span>
                <span className="muet">{euros(n(x.balance))} sur {euros(a.plafond.montant)}</span>
              </div>
              <div className="jauge"><div style={{ width: a.plafond.pct + '%', background: a.plafond.atteint ? 'var(--rouge)' : 'var(--vert)' }} /></div>
              <div className="petit">
                {a.plafond.atteint
                  ? <span className="c-rouge gras">Plafond atteint : les versements de {euros(n(x.monthly))}/mois sont à placer ailleurs.</span>
                  : a.plafond.moisAvant
                    ? <span className="muet">Encore {euros(a.plafond.restant)} possibles, plafond atteint dans {dureeMois(a.plafond.moisAvant)} au rythme actuel.</span>
                    : <span className="muet">Encore {euros(a.plafond.restant)} possibles.</span>}
              </div>
            </div>
          ))}
        </div>
        <div className="carte lateral">
          <h2>Fiscalité et inflation</h2>
          {detail && <Champ id="inflation" label="Inflation sur un an (%)" type="number" step="0.1" inputMode="decimal" value={s.inflation} onChange={setReglage('inflation')} />}
          <p className="petit muet">
            Le taux net retire les impôts et prélèvements sociaux. Le taux réel retire aussi l'inflation ({pct(n(s.inflation) / 100, 1)} sur un an, Insee, novembre 2026) :
            en dessous de zéro, l'argent perd du pouvoir d'achat. Les projections utilisent le taux net.
          </p>
          <ul className="fiscalite">
            {[...new Set(infos.map(({ a }) => a.type))].map((t) => (
              <li key={t}><b>{TYPES[t].nom}</b><span className="petit muet">{TYPES[t].note || 'Fiscalité non renseignée.'}</span></li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

/* ---------- Objectifs d'épargne : jauge et date d'arrivée estimée ---------- */
function ObjectifsEpargne({ data, s, e, m, o, liste }) {
  const L = liste('objectifs');
  const [edition, setEdition] = useState(null);
  const aujourdhui = moisCourant();
  const tauxNetDe = (p) => analyser(p, s.inflation).net;
  // Apport de la maison : calculé avec toute l'épargne (moins les projets prévus avant), comme dans Maison.
  const echeanceMaison = n(s.houseYear) ? `${Math.round(n(s.houseYear))}-12` : '';
  const maisonEtat = m.apport > 0 ? etatObjectif({ cible: m.apport, deja: o.dispo, mensuel: e.mensuel, taux: e.tauxNet * 100, echeance: echeanceMaison }, [], aujourdhui) : null;
  const lignes = [
    ...(maisonEtat ? [{ id: 'maison', label: 'Apport de la maison', auto: true, x: maisonEtat }] : []),
    ...data.objectifs.map((x) => ({ id: x.id, label: x.label, src: x, x: etatObjectif(x, data.savings, aujourdhui, tauxNetDe) })),
  ];
  const dans = (k) => (k <= 0 ? '' : ` (dans ${dureeMois(k)})`);
  return (
    <div className="carte">
      <div className="titre-ligne"><h2>Objectifs d'épargne</h2><span className="petit muet">Date d'arrivée estimée au rythme actuel, intérêts compris</span></div>
      <div className="objectifs">
        {lignes.map(({ id, label, auto, src, x }) => {
          const ouvert = edition === id;
          const couleur = x.atteint || x.aTemps !== false ? 'var(--vert)' : 'var(--barre, var(--encre))';
          return (
            <div className={'objectif obj-epargne' + (ouvert ? ' ouvert' : '')} key={id}>
              <div className="obj-tete">
                <IconeCat label={label} cle={auto ? 'maison' : undefined} />
                <div className="placement-nom">
                  <b>{label || 'Objectif'}</b>
                  <span className="petit muet">{auto ? "Toute l'épargne du foyer" : x.placement ? `Sur ${x.placement.label || 'le placement'}` : 'Mis de côté à part'}</span>
                </div>
                {!auto && (
                  <button className="btn-blanc petit-btn btn-modif" aria-expanded={ouvert} aria-label={(ouvert ? 'Terminer la modification de ' : 'Modifier ') + (label || 'cet objectif')} onClick={() => { vibrer(); setEdition(ouvert ? null : id); }}>
                    <Icone d={ouvert ? 'M5 12l5 5L20 7' : 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4'} taille={15} /><span>{ouvert ? 'OK' : 'Modifier'}</span>
                  </button>
                )}
              </div>
              <div className="obj-chiffres"><span className="gras">{euros(x.deja)}</span><span className="muet"> sur {euros(x.cible)}</span><span className="obj-pct">{Math.round(x.pct)} %</span></div>
              <div className="jauge epaisse" role="progressbar" aria-valuenow={Math.round(x.pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`${label} : ${Math.round(x.pct)} %`}>
                <div style={{ width: x.pct + '%', background: couleur }} />
              </div>
              {x.cible <= 0 ? <p className="petit muet">Indiquez le montant visé.</p>
                : x.atteint ? <p className="petit c-vert gras">Objectif atteint ✓</p>
                  : x.arrivee ? (
                    <p className="obj-date">Atteint en <b>{libelleMois(x.arrivee)}</b><span className="muet">{dans(x.mois)}</span></p>
                  ) : <p className="petit muet">Pas encore de date : ajoutez un versement mensuel.</p>}
              {!x.atteint && x.cible > 0 && <p className="petit muet">{x.mensuel > 0 ? `+ ${euros(x.mensuel)} par mois` : 'Aucun versement mensuel'}{x.taux > 0 ? ` · ${pct(x.taux, 2)} net` : ''}</p>}
              {!x.atteint && x.echeance && (
                x.aTemps
                  ? <p className="petit c-vert">Dans les temps pour {libelleMois(x.echeance)}.</p>
                  : x.besoin != null
                    ? <p className="petit c-rouge">Pour {libelleMois(x.echeance)}, il faudrait {euros(x.besoin)} par mois{x.besoin > x.mensuel ? ` (+ ${euros(x.besoin - x.mensuel)})` : ''}.</p>
                    : <p className="petit c-rouge">L'échéance de {libelleMois(x.echeance)} est passée.</p>
              )}
              {auto && <p className="petit muet">Calculé comme dans Maison : épargne totale, moins les projets prévus avant l'achat.</p>}
              {ouvert && src && (
                <div className="placement-form">
                  <label><span>Nom</span><Saisie className="in" value={src.label} maxLength={120} onChange={L.maj(id, 'label')} /></label>
                  <label><span>Montant visé (€)</span><Saisie className="in" type="number" min="0" inputMode="decimal" value={src.cible} onChange={L.maj(id, 'cible')} /></label>
                  <label><span>Où est l'argent</span>
                    <select className="in" value={src.placement || ''} onChange={L.maj(id, 'placement')}>
                      <option value="">Montant saisi à la main</option>
                      {data.savings.map((p) => <option key={p.id} value={p.id}>{p.label || 'Placement'} ({PROPRIOS[p.owner || 'commun']})</option>)}
                    </select>
                  </label>
                  {!src.placement && <label><span>Déjà de côté (€)</span><Saisie className="in" type="number" min="0" inputMode="decimal" value={src.deja} onChange={L.maj(id, 'deja')} /></label>}
                  <label><span>Versé par mois (€)</span><Saisie className="in" type="number" min="0" inputMode="decimal" placeholder={x.placement ? String(n(x.placement.monthly)) : ''} value={src.mensuel ?? ''} onChange={L.maj(id, 'mensuel')} /></label>
                  <label><span>Pour quand (facultatif)</span><input className="in" type="month" value={src.echeance || ''} onChange={L.maj(id, 'echeance')} /></label>
                  {x.placement && <p className="petit muet obj-aide">Le solde et le taux viennent du placement. Laissez « versé par mois » vide pour reprendre son versement.</p>}
                  <button className="btn-blanc c-rouge supprimer-placement" onClick={() => { setEdition(null); L.supprimer(src); }}>Supprimer cet objectif</button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <button className="ajout" onClick={() => setEdition(L.ajouter({ label: 'Nouvel objectif', cible: 5000, deja: 0, mensuel: 100 }))}>+ Ajouter un objectif</button>
    </div>
  );
}

function PortefeuillePEA({ data, actions, qui, setToast }) {
  const [ouvert, setOuvert] = useState(null);
  const [apercu, setApercu] = useState(null);
  const [lecture, setLecture] = useState(false);
  const [erreur, setErreur] = useState('');
  const nom = PROPRIOS[qui];
  const achats = Object.fromEntries(Object.entries(data.pea.achats).filter(([, a]) => (a.proprio || 'flo') === qui));
  const lignes = portefeuille(achats, data.pea.cours);
  const lire = async (ev) => {
    const f = ev.target.files?.[0];
    ev.target.value = '';
    if (!f) return;
    setErreur(''); setLecture(true);
    try {
      const r = lireRelevePDF(await textePDF(new Uint8Array(await f.arrayBuffer())));
      const { achats: lus } = lireAchatsPEA(r.ops);
      if (!lus.length) throw new Error("Aucun achat d'action ou d'ETF trouvé sur ce relevé.");
      setApercu({ achats: lus, fichier: f.name });
    } catch (err) { setErreur(err.message || 'Relevé illisible.'); }
    setLecture(false);
  };
  const importer = (
    <label className="btn-blanc fichier">
      {lecture ? 'Lecture…' : 'Importer un relevé PDF'}
      <input type="file" accept=".pdf,application/pdf" onChange={lire} disabled={lecture} />
    </label>
  );
  const nouveaux = apercu ? apercu.achats.filter((a) => !data.pea.achats[a.cle]) : [];
  const blocImport = (
    <>
      {erreur && <p className="bandeau erreur" role="alert">{erreur}</p>}
      {apercu && (
        <div className="pile apercu-pea">
          <p className="petit muet">{apercu.fichier} · {apercu.achats.length} achat{apercu.achats.length > 1 ? 's' : ''} trouvé{apercu.achats.length > 1 ? 's' : ''}</p>
          <ul className="detail-mois">
            {apercu.achats.map((a) => (
              <li key={a.cle}><span>{new Date(a.date + 'T12:00:00').toLocaleDateString('fr-FR')} · {a.nom}{data.pea.achats[a.cle] ? ' (déjà importé)' : ''}</span><b>{centimes(a.montant)}</b></li>
            ))}
          </ul>
          <div className="titre-ligne" style={{ justifyContent: 'flex-start' }}>
            <button className="btn-noir" disabled={!nouveaux.length} onClick={() => {
              actions.peaAjouter(nouveaux.map((a) => ({ ...a, ...(qui === 'laura' ? { proprio: 'laura' } : {}) })));
              setToast({ texte: `${nouveaux.length} achat${nouveaux.length > 1 ? 's' : ''} ajouté${nouveaux.length > 1 ? 's' : ''} au PEA de ${nom}.` });
              setApercu(null);
            }}>
              {nouveaux.length ? `Ajouter au PEA de ${nom}` : 'Tout est déjà importé'}
            </button>
            <button className="btn-blanc" onClick={() => setApercu(null)}>Annuler</button>
          </div>
        </div>
      )}
    </>
  );
  if (!lignes.length) {
    return (
      <div className="carte">
        <div className="titre-ligne"><h2>PEA de {nom}</h2>{importer}</div>
        <p className="muet">Importez les relevés PDF du compte espèces PEA de {nom} : chaque achat d'action ou d'ETF apparaîtra ici, au cours du jour.</p>
        {blocImport}
      </div>
    );
  }
  const valorise = lignes.filter((l) => l.valeur != null);
  const valeur = valorise.reduce((t, l) => t + l.valeur, 0);
  const investiValorise = valorise.reduce((t, l) => t + l.investi, 0);
  const investi = lignes.reduce((t, l) => t + l.investi, 0);
  const pv = valeur - investiValorise;
  const lignePEA = data.savings.find((x) => analyser(x).type === 'pea' && x.owner === qui);
  const dateCours = valorise.map((l) => l.coursLe).filter(Boolean).sort().pop();
  const sansCours = !Object.keys(data.pea.cours).length;
  const plus = (v) => (v > 0 ? '+ ' : v < 0 ? '− ' : '') + euros(Math.abs(v));
  return (
    <div className="carte">
      <div className="titre-ligne">
        <h2>PEA de {nom}</h2>
        {importer}
      </div>
      {blocImport}
      <div className="titre-ligne">
        <span className="petit muet">{dateCours ? `Cours du ${new Date(dateCours).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : 'Cours pas encore récupérés'}</span>
      </div>
      <div className="grille3">
        <Kpi titre="Valeur actuelle" valeur={valorise.length ? euros(valeur) : '—'} sous={`pour ${euros(investiValorise)} investis`} />
        <div className={'carte kpi ' + (pv >= 0 ? 'bon' : 'alerte')}>
          <div className="lbl">Plus ou moins-value</div>
          <div className="grand">{valorise.length ? plus(pv) : '—'}</div>
          <div className="petit">{investiValorise > 0 && valorise.length ? pct(pv / investiValorise) : ''} depuis l'achat</div>
        </div>
        <Kpi titre="Total investi" valeur={euros(investi)} sous={`${Object.keys(achats).length} achats`} />
      </div>
      {sansCours && <p className="bandeau info">Les cours arrivent chaque soir de bourse, une fois la mise à jour automatique activée (voir le message de Claude).</p>}
      <div className="tableau t-pea" style={{ '--cols': '2fr 1fr 0.7fr 0.9fr 0.9fr 1fr 1fr' }}>
        <div className="ligne tete"><span>Titre</span><span>Symbole</span><span className="d">Parts</span><span className="d">Prix moyen</span><span className="d">Cours</span><span className="d">Valeur</span><span className="d">+/−</span></div>
        {lignes.map((l) => (
          <div key={l.cles[0]} className="pile serre ligne-pea">
            <div className="ligne">
              <button className="lien-titre" onClick={() => setOuvert(ouvert === l.cles[0] ? null : l.cles[0])} aria-expanded={ouvert === l.cles[0]}>
                <b>{l.nomCours || l.nom}</b><span className="petit muet"> · {l.achats} achat{l.achats > 1 ? 's' : ''}</span>
              </button>
              <Saisie className="in cellule" aria-label={'Symbole Yahoo Finance de ' + l.nom} placeholder="ex. DCAM.PA" value={l.ticker} maxLength={20}
                onChange={(ev) => actions.peaChamp(l.cles, 'ticker', ev.target.value.trim().toUpperCase())} />
              <span className="d" data-lbl="Parts">{l.inconnu ? '…' : (l.approx ? '≈ ' : '') + l.quantite}</span>
              <span className="d" data-lbl="Prix moyen">{l.pru != null && !l.inconnu ? centimes(l.pru) : '—'}</span>
              <span className="d" data-lbl="Cours">{l.cours != null ? centimes(l.cours) : (data.pea.cours[cleCours(l.ticker)]?.erreur ? 'introuvable' : '—')}</span>
              <span className="d gras" data-lbl="Valeur">{l.valeur != null ? euros(l.valeur) : '—'}</span>
              <span className={'d gras ' + (l.plusValue > 0 ? 'c-vert' : l.plusValue < 0 ? 'c-rouge' : '')} data-lbl="+/−">{l.pct != null ? (l.pct > 0 ? '+' : '') + pct(l.pct) : '—'}</span>
            </div>
            {ouvert === l.cles[0] && (
              <ul className="detail-mois achats-pea">
                {l.cles.map((k) => { const a = data.pea.achats[k]; return (
                  <li key={k}>
                    <span>{new Date(a.date + 'T12:00:00').toLocaleDateString('fr-FR')} · {centimes(a.montant)}</span>
                    <label className="petit">Parts <Saisie className="in court" type="number" min="0" step="1" inputMode="numeric" aria-label="Nombre de parts" placeholder={a.quantiteEstimee != null ? String(a.quantiteEstimee) : '?'} value={a.quantite ?? ''} onChange={(ev) => actions.peaChamp([k], 'quantite', ev.target.value)} /></label>
                    <BoutonSuppr label={'achat du ' + a.date} onClick={() => actions.peaSupprimer([k])} />
                  </li>
                ); })}
                <li className="petit muet">Le nombre de parts est estimé avec le cours du jour d'achat. Corrigez-le si besoin avec votre relevé de titres.</li>
              </ul>
            )}
          </div>
        ))}
      </div>
      {lignePEA && valorise.length > 0 && Math.abs(n(lignePEA.balance) - valeur) >= 1 && (
        <p className="bandeau info">
          Le placement « {lignePEA.label} » affiche {euros(n(lignePEA.balance))}.{' '}
          <button className="lien" onClick={() => actions.champ('savings', lignePEA.id, 'balance', Math.round(valeur))}>Mettre {euros(valeur)}, la valeur actuelle du portefeuille</button>
        </p>
      )}
    </div>
  );
}

const dureeMois = (m) => (m < 12 ? `${m} mois` : `${Math.floor(m / 12)} an${m >= 24 ? 's' : ''}${m % 12 ? ' et ' + (m % 12) + ' mois' : ''}`);

/* ---------- Maison ---------- */
function Maison({ s, b, e, m, o, detail, setReglage, data, annee }) {
  const avance = e.mensuel >= o.besoin;
  return (
    <div className="deux-col">
      <div className="carte lateral">
        <h2>Notre maison</h2>
        <Champ id="h-prix" label="Prix du bien (€)" type="number" min="0" step="5000" inputMode="decimal" value={s.housePrice} onChange={setReglage('housePrice')} />
        <Champ id="h-annee" label="Année d'achat visée" type="number" min="2000" max="2100" value={s.houseYear} onChange={setReglage('houseYear')} />
        {detail && (
          <>
            <div className="grille2 serre">
              <Champ id="h-taux" label="Taux du crédit (%)" type="number" step="0.05" min="0" value={s.loanRate} onChange={setReglage('loanRate')} />
              <Champ id="h-duree" label="Durée (ans)" type="number" min="1" max="40" value={s.loanYears} onChange={setReglage('loanYears')} />
              <Champ id="h-ass" label="Assurance (%/an)" type="number" step="0.05" min="0" value={s.insuranceRate} onChange={setReglage('insuranceRate')} />
              <Champ id="h-not" label="Frais de notaire (%)" type="number" step="0.5" min="0" value={s.notaryPct} onChange={setReglage('notaryPct')} />
              <Champ id="h-app" label="Apport en plus des frais (%)" type="number" step="1" min="0" max="100" value={s.downPct} onChange={setReglage('downPct')} />
            </div>
            <p className="petit muet">Taux de départ : environ 3,9 % sur 25 ans (moyenne de décembre 2026). Frais de notaire : environ 7,5 % dans l'ancien, 2,5 % dans le neuf.</p>
          </>
        )}
      </div>
      <div className="pile large principal">
        <div className="grille2">
          <Kpi titre="Apport nécessaire" valeur={euros(m.apport)} sous={`${euros(m.notaire)} de frais de notaire + ${euros(m.apportPrix)} d'apport`} />
          <Kpi titre="Mensualité du crédit" valeur={euros(m.mensualite)} sous={`sur ${n(s.loanYears)} ans, assurance comprise · emprunt de ${euros(m.emprunt)}`} />
          <Kpi titre="Coût total du crédit" valeur={euros(m.coutCredit)} sous={`${euros(m.interets)} d'intérêts + ${euros(m.assTotal)} d'assurance`} />
          <div className={'carte kpi ' + (m.trop ? 'alerte' : 'bon')}>
            <div className="lbl">Taux d'endettement</div>
            <div className="grand">{pct(m.endettement)}</div>
            <div className="petit">{m.trop ? 'Au-dessus de 35 % : les banques risquent de refuser.' : 'Sous la limite de 35 % des banques.'}</div>
          </div>
        </div>
        <div className="carte">
          <h2>Pour avoir l'apport en {n(s.houseYear)}</h2>
          <div className="titre-ligne petit"><span>Progression ({euros(o.dispo)} sur {euros(m.apport)})</span><b>{Math.round(o.pct)} %</b></div>
          <div className="jauge epaisse"><div style={{ width: o.pct + '%', background: 'var(--vert)' }} /></div>
          <div className="grille3">
            <div><div className="lbl">À mettre de côté</div><div className="grand">{euros(o.besoin)}/mois</div></div>
            <div><div className="lbl c-flo">Part de Flo</div><div className="grand c-flo">{euros(o.besoin * b.rf)}</div></div>
            <div><div className="lbl c-laura">Part de Laura</div><div className="grand c-laura">{euros(o.besoin * (1 - b.rf))}</div></div>
          </div>
          <p className={'bandeau ' + (avance ? 'bon' : 'info')}>
            {avance
              ? `Vous versez déjà ${euros(e.mensuel)} par mois : l'apport sera prêt à temps.`
              : `Vous versez ${euros(e.mensuel)} par mois : il manque ${euros(o.besoin - e.mensuel)} par mois pour être prêts en ${n(s.houseYear)}.`}
          </p>
          {detail && (
            <p className="petit muet">
              Calcul : votre épargne actuelle ({euros(e.total)}), moins les projets prévus avant {n(s.houseYear)} ({euros(o.projetsAvant)}), placée au rendement net moyen de {pct(e.tauxNet, 2)}, sur {o.mois} mois.
              Mensualité répartie au prorata : Flo {euros(m.mensualite * b.rf)}, Laura {euros(m.mensualite * (1 - b.rf))}.
              Prix maximal à 35 % d'endettement : {euros(m.prixMax)}.
            </p>
          )}
        </div>
        <Simulateur s={s} data={data} e={e} annee={annee} />
      </div>
    </div>
  );
}

/* ---------- Projets ---------- */
function Simulateur({ s, data, e, annee }) {
  const [h, setH] = useState({ hausseFlo: '', hausseLaura: '', enfant: false, coutEnfant: 600, voiture: false, prixVoiture: 20000, anneeVoiture: annee + 1 });
  const maj = (k) => (ev) => setH({ ...h, [k]: ev.target.type === 'checkbox' ? ev.target.checked : ev.target.value });
  const r = scenario({
    settings: s, expenses: data.expenses, savings: data.savings, projects: data.projects,
    epargneTotale: e.total, tauxNet: e.tauxNet, anneeActuelle: annee, moisActuel: new Date().getMonth() + 1,
  }, h);
  const { avant: A, apres: B } = r;
  const manque = (x) => Math.max(0, x.o.besoin - e.mensuel);
  const lignes = [
    ['Reste à vivre de Flo', A.b.resteFlo, B.b.resteFlo, euros, 1],
    ['Reste à vivre de Laura', A.b.resteLaura, B.b.resteLaura, euros, 1],
    ["Taux d'endettement pour la maison", A.m.endettement, B.m.endettement, (v) => pct(v), -1],
    ["À mettre de côté par mois pour l'apport", A.o.besoin, B.o.besoin, euros, -1],
    ['Manque par mois, avec vos versements actuels', manque(A), manque(B), euros, -1],
  ];
  const change = h.hausseFlo || h.hausseLaura || h.enfant || h.voiture;
  return (
    <div className="carte">
      <h2>Et si… ?</h2>
      <p className="petit muet">Testez un changement de vie et voyez son effet sur votre budget et sur la maison. Rien n'est enregistré.</p>
      <div className="grille-scenario">
        <Champ id="sc-flo" label="Hausse du salaire de Flo (€/mois)" type="number" step="50" inputMode="decimal" value={h.hausseFlo} onChange={maj('hausseFlo')} placeholder="0" />
        <Champ id="sc-laura" label="Hausse du revenu de Laura (€/mois)" type="number" step="50" inputMode="decimal" value={h.hausseLaura} onChange={maj('hausseLaura')} placeholder="0" />
        <div className="pile serre">
          <label className="case"><input type="checkbox" checked={h.enfant} onChange={maj('enfant')} /> Un enfant</label>
          {h.enfant && <Champ id="sc-enf" label="Coût par mois (€)" type="number" min="0" step="50" inputMode="decimal" value={h.coutEnfant} onChange={maj('coutEnfant')} />}
        </div>
        <div className="pile serre">
          <label className="case"><input type="checkbox" checked={h.voiture} onChange={maj('voiture')} /> Une voiture</label>
          {h.voiture && (
            <div className="grille2 serre">
              <Champ id="sc-vp" label="Prix (€)" type="number" min="0" step="1000" inputMode="decimal" value={h.prixVoiture} onChange={maj('prixVoiture')} />
              <Champ id="sc-va" label="Année" type="number" min={annee} max="2100" value={h.anneeVoiture} onChange={maj('anneeVoiture')} />
            </div>
          )}
        </div>
      </div>
      <div className="tableau compact" style={{ '--cols': '2fr 1fr 1fr' }}>
        <div className="ligne tete"><span /><span className="d">Aujourd'hui</span><span className="d">Avec ce scénario</span></div>
        {lignes.map(([nom, a, b2, f, sens]) => {
          const mieux = Math.abs(b2 - a) < 0.5 ? '' : (b2 - a) * sens > 0 ? 'c-vert' : 'c-rouge';
          return (
            <div className="ligne" key={nom}>
              <span>{nom}</span><span className="d" data-lbl="Aujourd'hui">{f(a)}</span><span className={'d gras ' + mieux} data-lbl="Avec ce scénario">{f(b2)}</span>
            </div>
          );
        })}
      </div>
      {change && (
        <p className={'bandeau ' + (B.m.trop ? 'erreur' : manque(B) > 0 ? 'info' : 'bon')}>
          {B.m.trop ? `Avec ce scénario, l'endettement dépasse 35 % : les banques risquent de refuser le crédit.`
            : manque(B) > 0 ? `Avec ce scénario, il faudrait verser ${euros(manque(B))} de plus par mois pour avoir l'apport en ${n(s.houseYear)}.`
              : `Avec ce scénario, l'apport reste prêt à temps pour ${n(s.houseYear)}.`}
        </p>
      )}
    </div>
  );
}

function Projets({ data, s, e, m, annee, detail, liste }) {
  const L = liste('projects');
  const proj = useMemo(() => projection({
    epargneTotale: e.total, mensuel: e.mensuel, taux: e.tauxNet, projets: data.projects,
    anneeActuelle: annee, maisonAnnee: s.houseYear, apport: m.apport,
  }), [e.total, e.mensuel, e.tauxNet, data.projects, annee, s.houseYear, m.apport]);
  const objectifs = progressionObjectifs(proj, data.projects, { apport: m.apport, annee: s.houseYear });
  // Une seule échelle : l'épargne monte au-dessus de zéro, ce qui manque descend en dessous.
  const haut = Math.max(0, ...proj.map((p) => p.solde)), bas = Math.max(0, ...proj.map((p) => -p.solde));
  const ampl = Math.max(1, haut + bas), zero = (bas / ampl) * 100;
  const [anneeVue, setAnneeVue] = useState(null);
  const vue = proj.find((p) => p.annee === anneeVue);
  return (
    <div className="pile large">
      <div className="carte">
        <div className="titre-ligne"><h2>Notre épargne sur 10 ans</h2><span className="petit muet">Avec {euros(e.mensuel)} versés par mois et {pct(e.tauxNet, 2)} de rendement net</span></div>
        <div className={'graphe signe' + (bas > 0 ? ' avec-neg' : '')} style={{ '--zero': zero + '%' }} role="group" aria-label={proj.map((p) => `${p.annee} : ${euros(p.solde)}`).join(', ')}>
          {proj.map((p) => (
            <button className={'col' + (anneeVue === p.annee ? ' choisie' : '')} key={p.annee} aria-pressed={anneeVue === p.annee} aria-label={`Détail de ${p.annee}`}
              onClick={() => { vibrer(); setAnneeVue(anneeVue === p.annee ? null : p.annee); }}>
              <span className={'colonne' + (p.solde < 0 ? ' neg' : '')} style={{ '--h': Math.max(1, (Math.abs(p.solde) / ampl) * 100) + '%' }}>
                <span className="val">{(p.solde < 0 ? '−' : '') + (Math.abs(p.solde) >= 1000 ? Math.round(Math.abs(p.solde) / 1000) + ' k' : Math.round(Math.abs(p.solde)))}</span>
                <span className={'baton ' + (p.solde < 0 ? 'neg' : p.evenements.length ? 'evt' : '')} />
              </span>
            </button>
          ))}
        </div>
        <div className="graphe-axe">
          {proj.map((p) => <div key={p.annee} className={anneeVue === p.annee ? 'choisie' : ''}>{String(p.annee).slice(2)}{p.evenements.length > 0 && <i className="pastille-evt" title={p.evenements.join(', ')} />}</div>)}
        </div>
        {vue ? (
          <div className="detail-annee">
            <div className="titre-ligne"><b>En {vue.annee}</b><button className="btn-blanc petit-btn" onClick={() => setAnneeVue(null)}>Fermer</button></div>
            <div className="titre-ligne petit"><span>{vue.annee === annee ? "Épargne aujourd'hui" : 'Épargne au 1er janvier'}</span><span>{euros(vue.debut)}</span></div>
            {vue.versements > 0 && <div className="titre-ligne petit"><span>Versements de l'année</span><span className="c-vert">+ {euros(vue.versements)}</span></div>}
            {vue.interets !== 0 && <div className="titre-ligne petit"><span>Intérêts nets</span><span className="c-vert">+ {euros(vue.interets)}</span></div>}
            {vue.sorties.map((x, i) => (
              <div className="titre-ligne petit" key={i}><span className="avec-ico"><IconeCat label={x.label} />{x.label}{x.mois ? ` (${MOIS[x.mois - 1]})` : ''}</span><span className="c-rouge">− {euros(x.cout)}</span></div>
            ))}
            {vue.sorties.length === 0 && <p className="petit muet">Aucun projet prévu cette année.</p>}
            <div className="titre-ligne total-annee"><b>Épargne au 31 décembre</b><b className={vue.solde < 0 ? 'c-rouge' : ''}>{euros(vue.solde)}</b></div>
            {vue.solde < 0 && <p className="petit c-rouge">L'épargne ne suffit pas : il manque {euros(-vue.solde)} cette année.</p>}
          </div>
        ) : <p className="petit muet">Touchez une barre pour voir le détail de l'année.</p>}
        <p className="petit muet legende-graphe"><span><i className="carre vert" />Épargne</span><span><i className="carre orange" />Année avec un projet</span>{bas > 0 && <span><i className="carre rouge" />L'épargne ne suffit pas</span>}</p>
      </div>
      <div className="carte">
        <div className="titre-ligne"><h2>Où en sont nos objectifs</h2><span className="petit muet">Financés dans l'ordre des années, avec l'épargne prévue</span></div>
        {objectifs.length === 0 && <p className="muet">Ajoutez un projet avec un coût pour suivre sa progression.</p>}
        <div className="objectifs">
          {objectifs.map((x, i) => (
            <div className="objectif" key={i}>
              <div className="titre-ligne petit"><b>{x.label}</b><span className="muet">{euros(x.cout)} · {x.mois ? MOIS[x.mois - 1] + ' ' : ''}{x.annee}</span></div>
              {x.horsHorizon
                ? <p className="petit muet">Au-delà de 10 ans : pas encore calculé.</p>
                : (
                  <>
                    <div className="jauge epaisse"><div style={{ width: x.pct + '%', background: x.pct >= 100 ? 'var(--vert)' : x.pct >= 50 ? 'var(--laura)' : 'var(--rouge)' }} /></div>
                    <p className={'petit ' + (x.pct >= 100 ? 'c-vert gras' : 'muet')}>
                      {x.pct >= 100 ? 'Financé à temps ✓' : `Financé à ${Math.round(x.pct)} % : il manquera ${euros(x.manque)} en ${x.annee}.`}
                    </p>
                  </>
                )}
            </div>
          ))}
        </div>
      </div>
      <div className="deux-col">
        <div className="carte principal">
          <h2>Projets futurs</h2>
          <p className="petit muet">L'apport de la maison est ajouté automatiquement.</p>
          <div className="tableau t-projets" style={{ '--cols': '2fr 1fr 1fr 0.8fr 44px' }}>
            <div className="ligne tete"><span>Projet</span><span className="d">Coût</span><span className="d">Mois</span><span className="d">Année</span><span /></div>
            {data.projects.map((x) => (
              <div className="ligne" key={x.id}>
                <Saisie className="in cellule" aria-label="Nom du projet" value={x.label} maxLength={120} onChange={L.maj(x.id, 'label')} />
                <label className="mobile-lbl"><span>Coût</span><Saisie className="in cellule d gras" type="number" min="0" inputMode="decimal" aria-label="Coût en euros" value={x.cost} onChange={L.maj(x.id, 'cost')} /></label>
                <label className="mobile-lbl"><span>Mois</span>
                  <select className="in cellule" aria-label="Mois" value={x.month || ''} onChange={L.maj(x.id, 'month')}>
                    <option value="">—</option>
                    {MOIS.map((nm, i) => <option key={i} value={i + 1}>{nm}</option>)}
                  </select>
                </label>
                <label className="mobile-lbl"><span>Année</span><Saisie className="in cellule d" type="number" min="2000" max="2100" aria-label="Année" value={x.year} onChange={L.maj(x.id, 'year')} /></label>
                <BoutonSuppr label={x.label} onClick={() => L.supprimer(x)} />
              </div>
            ))}
            <div className="ligne pied"><span>Apport maison</span><span className="d">{euros(m.apport)}</span><span /><span className="d">{n(s.houseYear)}</span><span /></div>
          </div>
          <button className="ajout" onClick={() => L.ajouter({ label: 'Nouveau projet', cost: 0, month: new Date().getMonth() + 1, year: annee + 2 })}>+ Ajouter un projet</button>
        </div>
        {detail && (
          <div className="carte lateral">
            <h2>Année par année</h2>
            {proj.map((p) => (
              <div className="titre-ligne petit annee" key={p.annee}>
                <span>{p.annee}</span><span className="c-laura">{p.evenements.join(', ')}</span><b className={p.solde < 0 ? 'c-rouge' : ''}>{euros(p.solde)}</b>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- Revenus, cabinet de Laura et impôts ---------- */
let travailleur = null;
let numero = 0;
function useFiscal(params) {
  const cle = JSON.stringify(params);
  const [etat, setEtat] = useState({ resultat: null, calcul: true, erreur: '' });
  useEffect(() => {
    setEtat((e) => ({ ...e, calcul: true }));
    const t = setTimeout(() => {
      travailleur ||= new Worker(new URL('./lib/fiscal.worker.js', import.meta.url), { type: 'module' });
      const id = ++numero;
      const recu = (ev) => {
        if (ev.data.id !== id) return;
        travailleur.removeEventListener('message', recu);
        setEtat(ev.data.erreur ? { resultat: null, calcul: false, erreur: ev.data.erreur } : { resultat: ev.data.resultat, calcul: false, erreur: '' });
      };
      travailleur.addEventListener('message', recu);
      travailleur.postMessage({ id, params });
    }, 250);
    return () => clearTimeout(t);
  }, [cle]); // eslint-disable-line
  return etat;
}

function Revenus({ s, detail, setReglage, actions }) {
  const modeRecettes = n(s.lauraMode) === 1;
  const params = {
    flo: { netMensuel: n(s.salaryFlo), cadre: n(s.floCadre) !== 0 },
    laura: { mode: modeRecettes ? 'recettes' : 'net', netAnnuel: n(s.salaryLaura) * 12, recettes: n(s.lauraRecettes), charges: n(s.lauraCharges), nonConventionnees: n(s.lauraNonConv), depassements: n(s.lauraDepassements) },
    enfants: n(s.enfants),
  };
  const { resultat: r, calcul, erreur } = useFiscal(params);
  const pacs = n(s.pacs) === 1;
  const impot = r ? (pacs ? r.couple : r.separes) : 0;
  const gain = r ? r.separes - r.couple : 0;
  const mens = (v) => euros(v / 12);
  return (
    <div className="pile large">
      <div className="carte cabinet">
        <div className="titre-ligne">
          <h2><span aria-hidden="true">🦷 </span>Cabinet de Laura</h2>
          <span className="petit muet">Chirurgien-dentiste libérale · calculs du simulateur de l'Urssaf</span>
        </div>
        <div className="segment" role="group" aria-label="Point de départ du calcul">
          <button aria-pressed={!modeRecettes} onClick={() => actions.reglage('lauraMode', 0)}>Je connais mon revenu net</button>
          <button aria-pressed={modeRecettes} onClick={() => actions.reglage('lauraMode', 1)}>Je pars de mes recettes</button>
        </div>
        {modeRecettes ? (
          <div className="grille2 serre">
            <Champ id="l-rec" label="Recettes de l'année (€)" type="number" min="0" step="1000" inputMode="decimal" value={s.lauraRecettes} onChange={setReglage('lauraRecettes')} />
            <Champ id="l-ch" label="Charges du cabinet sur l'année (€)" type="number" min="0" step="1000" inputMode="decimal" value={s.lauraCharges} onChange={setReglage('lauraCharges')} />
            <Champ id="l-nc" label="Dont recettes non conventionnées (€)" type="number" min="0" step="500" inputMode="decimal" value={s.lauraNonConv} onChange={setReglage('lauraNonConv')} />
            <Champ id="l-dep" label="Dépassements d'honoraires (€)" type="number" min="0" step="500" inputMode="decimal" value={s.lauraDepassements} onChange={setReglage('lauraDepassements')} />
          </div>
        ) : (
          <p className="petit muet">Calcul à partir du revenu net de Laura indiqué dans l'onglet Budget : {euros(n(s.salaryLaura))} par mois, soit {euros(n(s.salaryLaura) * 12)} par an. L'appli retrouve les recettes et les cotisations correspondantes.</p>
        )}
        {erreur && <p className="bandeau erreur">{erreur}</p>}
        {!r && !erreur && <p role="status" className="muet">Calcul en cours…</p>}
        {r && (
          <div className={'pile' + (calcul ? ' recalcul' : '')}>
            <div className="grille3">
              <Kpi titre="Recettes" valeur={euros(r.laura.recettes)} sous={`${mens(r.laura.recettes)} par mois`} />
              <Kpi titre="Cotisations et contributions" valeur={euros(r.laura.cotisations)} sous={`${r.laura.recettes > 0 ? Math.round((r.laura.cotisations / r.laura.recettes) * 100) : 0} % des recettes · ${mens(r.laura.cotisations)}/mois`} />
              <Kpi titre="Revenu net avant impôt" valeur={euros(r.laura.net)} sous={`${mens(r.laura.net)} par mois`} couleur="var(--laura-txt)" />
            </div>
            {modeRecettes && Math.abs(r.laura.net / 12 - n(s.salaryLaura)) > 1 && (
              <p className="bandeau info">
                Le budget compte {euros(n(s.salaryLaura))} par mois pour Laura. Ce calcul donne {mens(r.laura.net)}.{' '}
                <button className="lien" onClick={() => actions.reglage('salaryLaura', Math.round(r.laura.net / 12))}>Utiliser {mens(r.laura.net)} dans le budget</button>
              </p>
            )}
            <div className="cotisations">
              {r.laura.postes.map((x) => (
                <div className="barre-ligne" key={x.nom}>
                  <div className="titre-ligne petit"><span>{x.nom}</span><b>{euros(x.montant)}</b></div>
                  <div className="jauge"><div style={{ width: (x.montant / Math.max(...r.laura.postes.map((y) => y.montant))) * 100 + '%', background: 'var(--laura)' }} /></div>
                </div>
              ))}
            </div>
            {detail && (
              <p className="petit muet">
                Charges déduites : {euros(r.laura.charges)}. L'Assurance maladie prend en charge {euros(r.laura.participationCPAM)} de cotisations (activité conventionnée).
                Calcul pour une activité exercée toute l'année, hors début d'activité.
              </p>
            )}
          </div>
        )}
      </div>

      <div className="carte">
        <div className="titre-ligne">
          <h2>Impôt sur le revenu du foyer</h2>
          <span className="petit muet">Barème 2026 (revenus 2025)</span>
        </div>
        <div className="segment" role="group" aria-label="Situation">
          <button aria-pressed={!pacs} onClick={() => actions.reglage('pacs', 0)}>En union libre</button>
          <button aria-pressed={pacs} onClick={() => actions.reglage('pacs', 1)}>Pacsés ou mariés</button>
        </div>
        {detail && (
          <div className="grille2 serre">
            <Champ id="i-enf" label="Enfants à charge" type="number" min="0" max="10" value={s.enfants} onChange={setReglage('enfants')} />
            <label className="pile serre"><span className="lbl">Statut de Flo</span>
              <select className="in" value={n(s.floCadre) === 0 ? 0 : 1} onChange={(ev) => actions.reglage('floCadre', Number(ev.target.value))}>
                <option value={1}>Salarié cadre</option><option value={0}>Salarié non cadre</option>
              </select>
            </label>
          </div>
        )}
        {r && (
          <div className={'pile' + (calcul ? ' recalcul' : '')}>
            <div className="grille3">
              <div className="carte kpi sombre">
                <div className="lbl">Impôt du foyer</div>
                <div className="grand">{euros(impot)}<span className="petit"> /an</span></div>
                <div className="petit muet">{mens(impot)} par mois · {pct(impot / Math.max(1, r.flo.net + r.laura.net))} de vos revenus nets</div>
              </div>
              <Kpi titre="Part de Flo" valeur={euros(pacs ? impot * r.partFloCouple : r.flo.impotSeul)} sous={`${mens(pacs ? impot * r.partFloCouple : r.flo.impotSeul)} par mois`} couleur="var(--flo-txt)" />
              <Kpi titre="Part de Laura" valeur={euros(pacs ? impot * (1 - r.partFloCouple) : r.laura.impotSeule)} sous={`${mens(pacs ? impot * (1 - r.partFloCouple) : r.laura.impotSeule)} par mois`} couleur="var(--laura-txt)" />
            </div>
            {gain > 1 && (
              <p className={'bandeau ' + (pacs ? 'bon' : 'info')}>
                {pacs
                  ? `En déclarant ensemble, vous payez ${euros(gain)} de moins par an qu'en union libre.`
                  : `Pacsés ou mariés, vous paieriez ${euros(r.couple)} au lieu de ${euros(r.separes)} : ${euros(gain)} de moins par an.`}
              </p>
            )}
            <div className="tableau compact" style={{ '--cols': '1.6fr 1fr 1fr' }}>
              <div className="ligne tete"><span /><span className="d c-flo">Flo</span><span className="d c-laura">Laura</span></div>
              <div className="ligne"><span>Revenu net avant impôt</span><span className="d" data-lbl="Flo">{euros(r.flo.net)}</span><span className="d" data-lbl="Laura">{euros(r.laura.net)}</span></div>
              {detail && <div className="ligne"><span>Salaire brut</span><span className="d" data-lbl="Flo">{euros(r.flo.brut)}</span><span className="d muet" data-lbl="Laura">—</span></div>}
              {detail && <div className="ligne"><span>Net imposable</span><span className="d" data-lbl="Flo">{euros(r.flo.netImposable)}</span><span className="d" data-lbl="Laura">{euros(r.laura.imposable)}</span></div>}
              {detail && <div className="ligne"><span>Abattement de 10 % (frais)</span><span className="d" data-lbl="Flo">− {euros(r.flo.abattement)}</span><span className="d muet" data-lbl="Laura">—</span></div>}
              <div className="ligne"><span>Revenu imposable</span><span className="d gras" data-lbl="Flo">{euros(r.flo.imposable)}</span><span className="d gras" data-lbl="Laura">{euros(r.laura.imposable)}</span></div>
              <div className="ligne"><span>Impôt en déclarant seul</span><span className="d" data-lbl="Flo">{euros(r.flo.impotSeul)}</span><span className="d" data-lbl="Laura">{euros(r.laura.impotSeule)}</span></div>
            </div>
            <p className="petit muet">
              Le salaire de Flo est pris comme un net mensuel avant prélèvement à la source. En couple, la part de chacun est calculée au prorata du revenu imposable.
              Estimation : elle ne tient pas compte des réductions d'impôt (dons, emploi à domicile…) ni des autres revenus.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

/** Déplie la carte repliable qui contient cet élément. */
const ouvrirCarte = (el) => { const c = el.closest('.carte[data-replie="1"]'); c?.firstElementChild?.click(); };

/* ---------- Relevés bancaires ---------- */
const AUTRES_CATS = ['Revenus', 'Remboursements', 'Virements internes', 'Autres dépenses'];

function Releves({ data, detail, actions, setToast, moisGuide, cloturer }) {
  const fichierRef = useRef(null);
  const [validation, setValidation] = useState(false);
  const [compte, setCompte] = useState('commun');
  const [apercu, setApercu] = useState(null);
  const [erreurCSV, setErreurCSV] = useState('');
  const [lecture, setLecture] = useState(false);
  const tousMois = moisReleves(data.releves);
  const [choix, setChoix] = useState(null);
  const moisVu = choix && tousMois.includes(choix) ? choix : tousMois[0];
  const [filtre, setFiltre] = useState('tout');
  const postes = [...new Set(data.expenses.map((x) => x.label).filter(Boolean))];
  const categories = [...postes, ...AUTRES_CATS.filter((c) => !postes.includes(c))];
  const regles = Object.fromEntries(data.regles.map((r) => [r.mot, r.cat]));

  const lire = async (ev) => {
    const f = ev.target.files?.[0];
    ev.target.value = '';
    if (!f) return;
    setErreurCSV('');
    setLecture(true);
    try {
      const brut = await f.arrayBuffer();
      let lus, cpt = compte, note = '';
      if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
        const r = lireRelevePDF(await textePDF(new Uint8Array(brut)));
        if (estPEA(r.titulaire)) {
          const { achats, rembourse } = lireAchatsPEA(r.ops);
          if (!achats.length) throw new Error('Aucun achat de titres sur ce relevé PEA.');
          setApercu({ type: 'pea', achats, rembourse, fichier: f.name, proprio: 'flo' });
          setLecture(false);
          return;
        }
        lus = r.ops;
        if (r.commun) { cpt = 'commun'; note = 'Compte joint reconnu : enregistré comme compte commun.'; }
      } else {
        let texte = new TextDecoder('utf-8').decode(brut);
        if (texte.includes('\uFFFD')) texte = new TextDecoder('windows-1252').decode(brut); // vieux exports bancaires
        lus = lireCSV(texte);
      }
      // Virements entre vos comptes : remboursements (commun -> perso) ou virements internes.
      const { forcer, corrections } = classerVirements(lus, cpt, data.releves);
      // Achats Apple Pay déjà reçus : la ligne du relevé les remplace, sans compter deux fois.
      const { categories: catAP, retirer } = rapprocherApplePay(lus, cpt, data.releves);
      const ops = lus.map((o, i) => ({ ...o, categorie: forcer.get(i) || catAP.get(i) || categoriser(o, postes, regles) }));
      const nbRemb = [...forcer.values()].filter((c) => c === REMB).length;
      const nbInt = forcer.size - nbRemb;
      setApercu({
        ops, compte: cpt, fichier: f.name, corrections, retirer,
        note: [note,
          nbRemb ? `${nbRemb} remboursement${nbRemb > 1 ? 's' : ''} entre le compte commun et vos comptes perso.` : '',
          nbInt ? `${nbInt} virement${nbInt > 1 ? 's' : ''} entre vos comptes repéré${nbInt > 1 ? 's' : ''}.` : '',
          catAP.size ? `${catAP.size} achat${catAP.size > 1 ? 's' : ''} Apple Pay déjà reçu${catAP.size > 1 ? 's' : ''} : pas compté${catAP.size > 1 ? 's' : ''} deux fois.` : '',
        ].filter(Boolean).join(' '),
      });
    } catch (x) { setErreurCSV(x.message || 'Fichier illisible.'); }
    setLecture(false);
  };
  const retenir = (libelle, cat) => {
    const mot = motCle(libelle);
    if (mot) actions.regle(mot, cat);
    return mot;
  };
  const changerApercu = (i, cat) => {
    const mot = retenir(apercu.ops[i].libelle, cat);
    setApercu({ ...apercu, ops: apercu.ops.map((o, j) => (j === i || (mot && motCle(o.libelle) === mot) ? { ...o, categorie: cat } : o)) });
  };
  const enregistrer = () => {
    const parMois = {};
    for (const o of apercu.ops) (parMois[cleReleve(o.date.slice(0, 7), apercu.compte)] ||= []).push({ d: o.date, l: o.libelle, m: o.montant, c: o.categorie });
    // Achats Apple Pay remplacés par les lignes du relevé.
    const sansAP = (k) => (data.releves[k]?.ops || []).filter((o, j) => !apercu.retirer?.[k]?.has(j));
    const maj = {};
    for (const k of Object.keys(apercu.retirer || {})) maj[k] = sansAP(k);
    for (const [k, ops] of Object.entries(parMois)) maj[k] = fusionner(maj[k] || data.releves[k]?.ops, ops);
    // Côté autre compte, le virement correspondant prend la même catégorie (remboursement ou virement interne).
    for (const [k, m] of Object.entries(apercu.corrections || {})) {
      if (maj[k]) continue;
      maj[k] = data.releves[k].ops.map((o, j) => (m.has(j) ? { ...o, c: m.get(j) } : o));
    }
    actions.releves(maj, aPurger({ ...data.releves, ...maj }));
    setToast({ texte: `${apercu.ops.length} opérations enregistrées.` });
    setChoix(Object.keys(parMois).sort().pop().slice(0, 7));
    setApercu(null);
  };
  const changerStocke = (o, cat) => {
    retenir(o.libelle, cat);
    const ops = data.releves[o.cle].ops.map((x, j) => (j === o.i ? { ...x, c: cat } : x));
    actions.releves({ [o.cle]: ops });
  };
  const supprimerReleve = (cle) => {
    if (!window.confirm('Supprimer ce relevé ?')) return;
    actions.releves({}, [cle]);
  };

  const ops = moisVu ? opsDuMois(data.releves, moisVu, filtre) : [];
  const depensesPrevues = filtre === 'tout' ? data.expenses : data.expenses.filter((x) => x.owner === filtre);
  const comparaison = reelContrePrevu(ops, depensesPrevues);
  const reel = comparaison.reduce((t, x) => t + x.reel, 0);
  const prevu = depensesPrevues.reduce((t, x) => t + n(x.amount), 0);
  const revenus = ops.reduce((t, o) => (o.montant > 0 && o.categorie === 'Revenus' ? t + o.montant : t), 0);
  const depassements = comparaison.filter((x) => x.depasse);
  const maxBarre = Math.max(1, ...comparaison.map((x) => Math.max(x.reel, x.prevu || 0)));
  const relevesDuMois = moisVu ? Object.keys(data.releves).filter((k) => k.startsWith(moisVu + '_')) : [];

  return (
    <div className="pile large">
      {moisGuide && (() => {
        const nom = nomMois(moisGuide);
        const comptes = [['flo', 'Compte de Flo'], ['laura', 'Compte de Laura'], ['commun', 'Compte commun']]
          .map(([k, v]) => [k, v, (data.releves[cleReleve(moisGuide, k)]?.ops || []).length]);
        const importes = comptes.filter((c) => c[2] > 0).length;
        const aClasser = opsDuMois(data.releves, moisGuide).filter((o) => o.montant < 0 && o.categorie === 'Autres dépenses').length;
        const etape = importes === 0 ? 1 : 2;
        return (
          <div className="carte cloture">
            <div className="titre-ligne"><h2>Clôturer {nom}</h2><span className="petit muet">3 étapes</span></div>
            <ol className="etapes">
              <li className={importes === comptes.length ? 'fait' : etape === 1 ? 'en-cours' : ''}>
                <b>Importer les relevés de {nom.split(' ')[0]}</b>
                <ul className="comptes-cloture">
                  {comptes.map(([k, v, nb]) => (
                    <li key={k}>
                      <span>{nb ? '✓ ' : ''}{v}</span>
                      {nb ? <span className="petit muet">{nb} opérations</span>
                        : <button className="btn-blanc petit-btn" disabled={lecture} onClick={() => { setCompte(k); setTimeout(() => fichierRef.current?.click(), 0); }}>Importer le PDF</button>}
                    </li>
                  ))}
                </ul>
                <span className="petit muet">Un compte sans relevé ce mois-ci peut être laissé de côté.</span>
              </li>
              <li className={importes && !aClasser ? 'fait' : importes ? 'en-cours' : ''}>
                <b>Vérifier les catégories</b>
                {importes === 0 ? <span className="petit muet">Après l'import.</span>
                  : aClasser ? (
                    <span className="titre-ligne" style={{ justifyContent: 'flex-start' }}>
                      <span className="petit">{aClasser} dépense{aClasser > 1 ? 's' : ''} rangée{aClasser > 1 ? 's' : ''} dans « Autres dépenses »</span>
                      <button className="btn-blanc petit-btn" onClick={() => {
                        setChoix(moisGuide); setFiltre('tout');
                        setTimeout(() => { const d = document.getElementById('ops-du-mois'); if (d) { ouvrirCarte(d); d.open = true; d.scrollIntoView({ behavior: 'smooth' }); } }, 50);
                      }}>Vérifier</button>
                    </span>
                  ) : <span className="petit muet">Toutes les dépenses ont un poste.</span>}
              </li>
              <li className={importes ? 'en-cours' : ''}>
                <b>Valider le mois</b>
                <span className="petit muet">Garde une photo du budget de {nom} dans l'historique.</span>
                <button className="btn-noir" disabled={!importes || validation} onClick={async () => { setValidation(true); await cloturer(moisGuide); setValidation(false); }}>
                  {validation ? 'Enregistrement…' : `Clôturer ${nom}`}
                </button>
              </li>
            </ol>
          </div>
        );
      })()}
      <div className="carte">
        <h2>Importer un relevé bancaire</h2>
        <p className="petit muet">
          Choisissez un relevé PDF (celui que vous téléchargez chaque mois dans l'espace client) ou un export CSV.
          L'appli range chaque opération dans un poste du budget. Corrigez si besoin : elle retient vos choix pour la suite.
          Le fichier reste sur votre appareil, seules les opérations sont enregistrées.
        </p>
        <div className="titre-ligne" style={{ justifyContent: 'flex-start' }}>
          <label className="pile serre"><span className="lbl">Compte</span>
            <select className="in" value={compte} onChange={(ev) => setCompte(ev.target.value)}>
              <option value="commun">Compte commun</option><option value="flo">Compte de Flo</option><option value="laura">Compte de Laura</option>
            </select>
          </label>
          <label className="btn-noir fichier" style={{ alignSelf: 'flex-end' }}>{lecture ? 'Lecture…' : 'Choisir le relevé (PDF ou CSV)'}<input ref={fichierRef} type="file" accept=".pdf,application/pdf,.csv,text/csv,text/plain" onChange={lire} disabled={lecture} /></label>
        </div>
        {erreurCSV && <p className="bandeau erreur" role="alert">{erreurCSV}</p>}
      </div>

      {apercu?.type === 'pea' && (() => {
        const nouveaux = apercu.achats.filter((a) => !data.pea.achats[a.cle]);
        return (
          <div className="carte" data-ouvrir="1">
            <div className="titre-ligne"><h2>Relevé du PEA</h2><span className="petit muet">{apercu.fichier} · {apercu.achats.length} achat{apercu.achats.length > 1 ? 's' : ''}</span></div>
            <p className="petit muet">Ces achats vont dans le PEA choisi (onglet Épargne). Le nombre de parts est estimé avec le cours du jour d'achat, puis la valeur suit le cours de chaque titre.</p>
            <label className="pile serre" style={{ maxWidth: 220 }}><span className="lbl">PEA de</span>
              <select className="in" value={apercu.proprio} onChange={(ev) => setApercu({ ...apercu, proprio: ev.target.value })}><option value="flo">Flo</option><option value="laura">Laura</option></select>
            </label>
            <ul className="detail-mois">
              {apercu.achats.map((a) => (
                <li key={a.cle}><span>{new Date(a.date + 'T12:00:00').toLocaleDateString('fr-FR')} · {a.nom}{data.pea.achats[a.cle] ? ' (déjà importé)' : ''}</span><span className="tag">{a.ticker || 'symbole à préciser'}</span><b>{centimes(a.montant)}</b></li>
              ))}
            </ul>
            {apercu.rembourse > 0 && <p className="petit muet">Frais de bourse remboursés sur ce relevé : {centimes(apercu.rembourse)}.</p>}
            <div className="titre-ligne" style={{ justifyContent: 'flex-start' }}>
              <button className="btn-noir" disabled={!nouveaux.length} onClick={() => { actions.peaAjouter(nouveaux.map((a) => ({ ...a, ...(apercu.proprio === 'laura' ? { proprio: 'laura' } : {}) }))); setToast({ texte: `${nouveaux.length} achat${nouveaux.length > 1 ? 's' : ''} ajouté${nouveaux.length > 1 ? 's' : ''} au PEA de ${PROPRIOS[apercu.proprio]}.` }); setApercu(null); }}>
                {nouveaux.length ? `Ajouter ${nouveaux.length} achat${nouveaux.length > 1 ? 's' : ''} au PEA` : 'Tout est déjà importé'}
              </button>
              <button className="btn-blanc" onClick={() => setApercu(null)}>Annuler</button>
            </div>
          </div>
        );
      })()}

      {apercu && apercu.type !== 'pea' && (
        <div className="carte" data-ouvrir="1">
          <div className="titre-ligne">
            <h2>Vérifier avant d'enregistrer</h2>
            <span className="petit muet">{apercu.fichier} · {PROPRIOS[apercu.compte] === 'Commun' ? 'compte commun' : 'compte de ' + PROPRIOS[apercu.compte]} · {apercu.ops.length} opérations</span>
          </div>
          {apercu.note && <p className="bandeau bon">{apercu.note}</p>}
          <ListeOps ops={apercu.ops.map((o, i) => ({ ...o, i }))} categories={categories} onChange={(o, cat) => changerApercu(o.i, cat)} />
          <div className="titre-ligne" style={{ justifyContent: 'flex-start' }}>
            <button className="btn-noir" onClick={enregistrer}>Enregistrer {apercu.ops.length} opérations</button>
            <button className="btn-blanc" onClick={() => setApercu(null)}>Annuler</button>
          </div>
        </div>
      )}

      {tousMois.length === 0 && !apercu && <div className="carte"><p className="muet">Aucun relevé importé pour l'instant. Le suivi « réel contre prévu » apparaîtra ici.</p></div>}

      {moisVu && (
        <div className="carte">
          <div className="titre-ligne">
            <h2>Réel contre prévu</h2>
            <div className="titre-ligne">
              <select className="in court" aria-label="Mois" value={moisVu} onChange={(ev) => setChoix(ev.target.value)}>
                {tousMois.map((m) => <option key={m} value={m}>{nomMois(m)}</option>)}
              </select>
              <div className="segment petit-seg" role="group" aria-label="Compte">
                {[['tout', 'Tous'], ['commun', 'Commun'], ['flo', 'Flo'], ['laura', 'Laura']].map(([k, v]) => (
                  <button key={k} aria-pressed={filtre === k} onClick={() => setFiltre(k)}>{v}</button>
                ))}
              </div>
            </div>
          </div>
          <div className="grille3">
            <Kpi titre="Dépensé" valeur={euros(reel)} sous={`hors virements internes · ${ops.length} opérations`} />
            <Kpi titre="Prévu au budget" valeur={euros(prevu)} sous={filtre === 'tout' ? 'toutes les dépenses' : filtre === 'commun' ? 'dépenses communes' : 'dépenses perso de ' + PROPRIOS[filtre]} />
            <div className={'carte kpi ' + (reel > prevu ? 'alerte' : 'bon')}>
              <div className="lbl">Écart</div>
              <div className="grand">{reel > prevu ? '+ ' : '− '}{euros(Math.abs(reel - prevu))}</div>
              <div className="petit">{reel > prevu ? 'Au-dessus du budget.' : 'Dans le budget.'}{revenus > 0 ? ` Revenus reçus : ${euros(revenus)}.` : ''}</div>
            </div>
          </div>
          {depassements.length > 0 && (
            <div className="bandeau erreur" role="status">
              <b>{depassements.length} poste{depassements.length > 1 ? 's dépassent' : ' dépasse'} le budget :</b>{' '}
              {depassements.map((x) => `${x.categorie} (+ ${euros(x.reel - x.prevu)})`).join(', ')}.
            </div>
          )}
          <div className="comparaison">
            {comparaison.filter((x) => x.reel > 0).map((x) => (
              <div className="barre-ligne" key={x.categorie}>
                <div className="titre-ligne petit">
                  <span className={'avec-ico ' + (x.depasse ? 'c-rouge gras' : '')}><IconeCat label={x.categorie} />{x.depasse && '⚠ '}{x.categorie}</span>
                  <span className="muet">{euros(x.reel)}{x.prevu != null ? ` sur ${euros(x.prevu)} prévus` : ' · hors budget'}</span>
                </div>
                <div className="jauge double">
                  {x.prevu != null && <div className="repere" style={{ left: (x.prevu / maxBarre) * 100 + '%' }} />}
                  <div style={{ width: (x.reel / maxBarre) * 100 + '%', background: x.depasse ? 'var(--rouge)' : x.prevu == null ? 'var(--muet2)' : 'var(--vert)' }} />
                </div>
              </div>
            ))}
          </div>
          {comparaison.some((x) => x.reel === 0) && (
            <p className="petit muet"><b>Rien de dépensé pour l'instant :</b> {comparaison.filter((x) => x.reel === 0).map((x) => `${x.categorie} (${euros(x.prevu)})`).join(', ')}.</p>
          )}
          <p className="petit muet">Le trait vertical marque le montant prévu. Un compte perso est comparé aux dépenses perso de la personne.</p>
          <details id="ops-du-mois">
            <summary className="gras">Voir les {ops.length} opérations</summary>
            <ListeOps ops={ops} categories={categories} onChange={changerStocke} />
            <div className="titre-ligne" style={{ justifyContent: 'flex-start' }}>
              {relevesDuMois.map((k) => <button key={k} className="btn-blanc" onClick={() => supprimerReleve(k)}>Supprimer le relevé {k.endsWith('commun') ? 'commun' : 'de ' + PROPRIOS[k.slice(8)]}</button>)}
            </div>
          </details>
        </div>
      )}

      {tousMois.length > 0 && (() => {
        const abos = abonnements(data.releves);
        const actifs = abos.filter((x) => x.actif);
        const parMois = actifs.reduce((t, x) => t + x.montant, 0);
        const nomAbo = (x) => x.cle.replace(/\b\w/g, (c) => c.toUpperCase());
        return (
          <div className="carte">
            <div className="titre-ligne"><h2>Abonnements et prélèvements réguliers</h2>
              {actifs.length > 0 && <span className="petit muet">{euros(parMois)} par mois · {euros(parMois * 12)} par an</span>}</div>
            {tousMois.length < 2 ? <p className="muet">Il faut au moins deux mois de relevés pour repérer ce qui revient chaque mois.</p>
              : abos.length === 0 ? <p className="muet">Aucun prélèvement régulier repéré pour l'instant.</p>
                : (
                  <>
                    <p className="petit muet">Ce qui est débité une fois par mois, pour un montant proche. Regardez ce que vous pourriez résilier.</p>
                    <ul className="liste-abos">
                      {abos.map((x) => (
                        <li key={x.cle} className={x.actif ? '' : 'inactif'}>
                          <IconeCat label={nomAbo(x) + ' ' + x.categorie} />
                          <span className="pile serre"><b>{nomAbo(x)}</b><span className="petit muet">{x.categorie} · {x.actif ? `depuis ${x.mois} mois` : 'plus vu sur le dernier relevé'}</span></span>
                          <span className="pile serre d"><b>{centimes(x.montant)}</b><span className="petit muet">{euros(x.parAn)} par an</span></span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
          </div>
        );
      })()}

      {data.regles.length > 0 && (
        <div className="carte">
          <details>
            <summary className="gras">Classement appris ({data.regles.length})</summary>
            <p className="petit muet">Quand un libellé contient ce mot, l'opération va dans ce poste.</p>
            <ul className="detail-mois">
              {data.regles.map((r) => <li key={r.mot}><span>« {r.mot} »</span><b>{r.cat}</b><BoutonSuppr label={'la règle ' + r.mot} onClick={() => actions.oublierRegle(r.mot)} /></li>)}
            </ul>
          </details>
        </div>
      )}
    </div>
  );
}

function ListeOps({ ops, categories, onChange }) {
  return (
    <div className="tableau ops" style={{ '--cols': '0.8fr 2.4fr 0.9fr 1.5fr' }}>
      <div className="ligne tete"><span>Date</span><span>Libellé</span><span className="d">Montant</span><span>Poste</span></div>
      {ops.map((o) => (
        <div className="ligne" key={(o.cle || '') + o.i}>
          <span className="petit muet">{new Date(o.date + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span>
          <span className="libelle">{o.ap ? <span className="tag-ap">Apple Pay</span> : null}{o.libelle}</span>
          <span className={'d gras ' + (o.montant > 0 ? 'c-vert' : '')}>{o.montant > 0 ? '+ ' : ''}{centimes(o.montant)}</span>
          <select className="in cellule" aria-label={'Poste pour ' + o.libelle} value={o.categorie} onChange={(ev) => onChange(o, ev.target.value)}>
            {!categories.includes(o.categorie) && <option value={o.categorie}>{o.categorie}</option>}
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
      ))}
    </div>
  );
}

/* ---------- Historique ---------- */
function Historique({ data, s, b, e, m, setToast, detail, actions, mois, chargerMois: charger, cloturerMois, cloturer: cloturerMoisFn }) {
  const [choisi, setChoisi] = useState(null);
  const graphe = useRef(null);
  const [occupe, setOccupe] = useState(false);
  const [rapport, setRapport] = useState(null);
  // Mois à clôturer : celui du rappel (le mois dernier, s'il a été oublié), sinon le mois en cours.
  const courant = cloturerMois || moisCourant();
  const cloturer = async () => { setOccupe(true); await cloturerMoisFn(courant); setOccupe(false); };
  const [sauvegardes, setSauvegardes] = useState(null);
  useEffect(() => {
    getDocs(collection(db, 'foyer', 'principal', 'sauvegardes'))
      .then((snap) => setSauvegardes(snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, c) => c.id.localeCompare(a.id))))
      .catch(() => setSauvegardes('refus'));
  }, []);
  const telecharger = (texte, nom) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([texte], { type: 'application/json' }));
    a.download = nom;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const restaurer = async (x) => {
    if (!window.confirm(`Remettre toutes les données comme le ${new Date(x.creeLe).toLocaleDateString('fr-FR')} ? Les changements faits depuis seront perdus. Les mois clôturés sont conservés.`)) return;
    try {
      await actions.remplacerTout(lireFichier(x.donnees));
      setToast({ texte: 'Sauvegarde restaurée.' });
    } catch (err) { setToast({ texte: err.message || 'Restauration impossible.' }); }
  };
  const exporter = () => {
    const { exampleSavings, settings, expenses, savings, projects, objectifs, regles, releves, pea, profils } = data;
    const blob = new Blob([JSON.stringify({ exampleSavings, settings, expenses, savings, projects, objectifs, regles, releves, pea: { achats: pea.achats }, profils }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `budget-du-foyer-${courant}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const importer = async (ev) => {
    const f = ev.target.files?.[0];
    ev.target.value = '';
    if (!f) return;
    try {
      const d = lireFichier(await f.text());
      if (!window.confirm('Remplacer toutes les données actuelles (dépenses, épargne, projets, réglages) par celles du fichier ? Les mois clôturés sont conservés.')) return;
      await actions.remplacerTout(d);
      setToast({ texte: 'Données importées.' });
    } catch (x) { setToast({ texte: x.message || "Import impossible." }); }
  };
  const max = Math.max(1, ...(mois || []).map((x) => Math.max(x.communes, x.total)));
  const sel = mois?.find((x) => x.month === choisi);
  return (
    <div className="pile large">
      <BilanAnnee data={data} mois={mois} b={b} e={e} />
      <div className="carte">
        <div className="titre-ligne">
          <h2>Historique des mois</h2>
          <button className="btn-noir" onClick={cloturer} disabled={occupe}>{occupe ? 'Enregistrement…' : `Clôturer ${nomMois(courant)}`}</button>
        </div>
        <p className="petit muet">À la fin de chaque mois, « Clôturer » garde une photo du budget : dépenses, part de chacun et épargne.</p>
        {mois === null && <p role="status">Chargement…</p>}
        {mois?.length === 0 && <p className="muet">Aucun mois clôturé pour l'instant.</p>}
        {mois?.length > 0 && (
          <>
            <div ref={graphe} className="graphe histo" role="group" aria-label={mois.map((x) => `${nomMois(x.month)} : ${euros(x.total)} de dépenses`).join(', ')}>
              {mois.map((x) => (
                <button className={'col' + (choisi === x.month ? ' choisi' : '')} key={x.month} onClick={() => setChoisi(choisi === x.month ? null : x.month)} aria-pressed={choisi === x.month} aria-label={`Voir ${nomMois(x.month)}`}>
                  <span className="val">{Math.round(x.total)}</span>
                  <div className="pile-baton" style={{ height: (x.total / max) * 100 + '%' }}>
                    <div style={{ flex: x.persoLaura, background: 'var(--laura)' }} />
                    <div style={{ flex: x.persoFlo, background: 'var(--flo)' }} />
                    <div style={{ flex: x.communes, background: 'var(--encre)' }} />
                  </div>
                  <span className="mois">{new Date(x.month + '-01T12:00:00').toLocaleDateString('fr-FR', { month: 'short' })}</span>
                </button>
              ))}
            </div>
            <p className="petit muet legende-graphe"><span><i className="carre" style={{ background: 'var(--encre)' }} />Commun</span><span><i className="carre" style={{ background: 'var(--flo)' }} />Perso Flo</span><span><i className="carre" style={{ background: 'var(--laura)' }} />Perso Laura</span></p>
            {sel ? (
              <div className="detail-annee" key={sel.month}>
                <div className="titre-ligne"><b>{nomMois(sel.month).replace(/^./, (c) => c.toUpperCase())}</b><button className="btn-blanc petit-btn" onClick={() => setChoisi(null)}>Fermer</button></div>
                <div className="titre-ligne petit"><span>Revenus</span><span>{euros(sel.salaryFlo + sel.salaryLaura)} <span className="muet">(Flo {euros(sel.salaryFlo)}, Laura {euros(sel.salaryLaura)})</span></span></div>
                <div className="titre-ligne petit"><span>Dépenses</span><span>{euros(sel.total)} <span className="muet">dont {euros(sel.communes)} en commun</span></span></div>
                <div className="titre-ligne petit"><span>Épargne</span><span><span className="c-vert">{euros(sel.epargne)}</span> <span className="muet">+ {euros(sel.versements)}/mois</span></span></div>
                <ul className="detail-mois">
                  {sel.expenses.map((x) => <li key={x.id}><span>{x.label}</span><span className={'tag ' + x.owner}>{PROPRIOS[x.owner]}</span><b>{euros(x.amount)}</b></li>)}
                </ul>
                <span className="petit muet">Clôturé par {sel.createdBy?.split('@')[0]} le {new Date(sel.createdAt).toLocaleDateString('fr-FR')}</span>
              </div>
            ) : <p className="petit muet">Touchez un mois pour voir son détail.</p>}
            <div className="tableau t-mois" style={{ '--cols': detail ? '1.3fr 1fr 1fr 1fr 1fr' : '1.3fr 1fr 1fr 1fr' }}>
              <div className="ligne tete"><span>Mois</span><span className="d">Commun</span><span className="d c-flo">Flo</span><span className="d c-laura">Laura</span>{detail && <span className="d c-vert">Épargne</span>}</div>
              {[...mois].reverse().map((x) => (
                <button className="ligne cliquable" key={x.month} onClick={() => { setChoisi(x.month); graphe.current?.scrollIntoView({ behavior: sansAnim() ? 'auto' : 'smooth', block: 'start' }); }}>
                  <span className="gras">{nomMois(x.month)}</span><span className="d" data-lbl="Commun">{euros(x.communes)}</span>
                  <span className="d c-flo" data-lbl="Flo">{euros(x.partFlo + x.persoFlo)}</span><span className="d c-laura" data-lbl="Laura">{euros(x.partLaura + x.persoLaura)}</span>
                  {detail && <span className="d c-vert" data-lbl="Épargne">{euros(x.epargne)}</span>}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      <Evolution mois={mois} releves={data.releves} />
      <ExportPDF data={data} mois={mois} ouvrir={(type, periode) => setRapport({ type, periode })} />
      {rapport && <Rapport {...rapport} data={data} s={s} b={b} e={e} m={m} mois={mois} onClose={() => setRapport(null)} />}
      <div className="carte">
        <h2>Sauvegarde</h2>
        <p className="petit muet">Une sauvegarde est faite automatiquement le 1er de chaque mois. Les 12 dernières sont gardées.</p>
        {sauvegardes === null && <p className="petit muet" role="status">Chargement…</p>}
        {sauvegardes === 'refus' && <p className="bandeau info">Les sauvegardes automatiques sont bien faites, mais l'appli n'a pas encore le droit de les lire : il manque une ligne dans les règles Firestore (voir le message de Claude).</p>}
        {Array.isArray(sauvegardes) && sauvegardes.length === 0 && <p className="muet">Aucune sauvegarde automatique pour l'instant : la première sera faite le 1er du mois.</p>}
        {Array.isArray(sauvegardes) && sauvegardes.length > 0 && (
          <ul className="detail-mois">
            {sauvegardes.map((x) => (
              <li key={x.id}>
                <span>{nomMois(x.id).replace(/^./, (c) => c.toUpperCase())} <span className="petit muet">· {Math.max(1, Math.round((x.taille || 0) / 1024))} Ko</span></span>
                <span className="titre-ligne">
                  <button className="btn-blanc petit-btn" onClick={() => telecharger(x.donnees, `budget-du-foyer-sauvegarde-${x.id}.json`)}>Télécharger</button>
                  <button className="btn-blanc petit-btn" onClick={() => restaurer(x)}>Restaurer</button>
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="petit muet">Vous pouvez aussi télécharger une copie maintenant, ou remplacer les données par un fichier.</p>
        <div className="titre-ligne" style={{ justifyContent: 'flex-start' }}>
          <button className="btn-blanc" onClick={exporter}>Télécharger une sauvegarde</button>
          <label className="btn-blanc fichier">Importer un fichier<input type="file" accept="application/json,.json" onChange={importer} /></label>
        </div>
      </div>
    </div>
  );
}

/* ---------- Export PDF : un mois ou une année, prêt à imprimer ou à enregistrer en PDF ---------- */
function budgetDuMois(snap, s, b, data) {
  if (!snap) {
    return { salaryFlo: n(s.salaryFlo), salaryLaura: n(s.salaryLaura), communes: b.communes, partFlo: b.partFlo, partLaura: b.partLaura, persoFlo: b.persoFlo, persoLaura: b.persoLaura, total: b.total, versFlo: b.versFlo, versLaura: b.versLaura, expenses: data.expenses, rf: b.rf };
  }
  const rev = n(snap.salaryFlo) + n(snap.salaryLaura);
  return { ...snap, versFlo: n(snap.versFlo ?? b.versFlo), versLaura: n(snap.versLaura ?? b.versLaura), rf: rev > 0 ? n(snap.salaryFlo) / rev : 0.5 };
}

function Rapport({ type, periode, data, s, b, e, m, mois, onClose }) {
  const auj = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const clos = Object.fromEntries((mois || []).map((x) => [x.month, x]));
  const titreMois = (x) => nomMois(x).replace(/^./, (c) => c.toUpperCase());
  useEffect(() => {
    const avant = document.title;
    document.title = type === 'mois' ? `Budget du foyer - ${nomMois(periode)}` : `Budget du foyer - bilan ${periode}`;
    document.body.classList.add('avec-rapport');
    return () => { document.title = avant; document.body.classList.remove('avec-rapport'); };
  }, [type, periode]);

  const Placements = () => (
    <section>
      <h2>Épargne et placements <span className="r-note">au {auj}</span></h2>
      <table><thead><tr><th>Placement</th><th>Titulaire</th><th className="d">Taux</th><th className="d">Versement</th><th className="d">Solde</th></tr></thead>
        <tbody>{data.savings.map((x) => <tr key={x.id}><td>{x.label}</td><td>{PROPRIOS[x.owner || 'commun']}</td><td className="d">{pct(n(x.rate) / 100, 2)}</td><td className="d">{euros(n(x.monthly))}/mois</td><td className="d">{euros(n(x.balance))}</td></tr>)}</tbody>
        <tfoot><tr><td colSpan="3">Total</td><td className="d">{euros(e.mensuel)}/mois</td><td className="d">{euros(e.total)}</td></tr></tfoot>
      </table>
    </section>
  );

  let corps;
  if (type === 'mois') {
    const bud = budgetDuMois(clos[periode], s, b, data);
    const ops = opsDuMois(data.releves, periode);
    const comp = ops.length ? reelContrePrevu(ops, bud.expenses).filter((x) => x.categorie !== 'Remboursements') : [];
    const reel = depenseReelle(data.releves, periode);
    const reste = (k) => (k === 'flo' ? bud.salaryFlo - bud.partFlo - bud.persoFlo - bud.versFlo : bud.salaryLaura - bud.partLaura - bud.persoLaura - bud.versLaura);
    const lignes = (o) => bud.expenses.filter((x) => (x.owner || 'commun') === o);
    corps = (
      <>
        <div className="r-chiffres">
          <div><span>Revenus du foyer</span><b>{euros(bud.salaryFlo + bud.salaryLaura)}</b></div>
          <div><span>Dépenses prévues</span><b>{euros(bud.total)}</b></div>
          <div><span>Dépenses réelles</span><b>{ops.length ? euros(reel) : '—'}</b></div>
          <div><span>Épargne totale</span><b>{euros(clos[periode]?.epargne ?? e.total)}</b></div>
        </div>
        <section>
          <h2>Revenus et répartition</h2>
          <table><thead><tr><th /><th className="d">Flo</th><th className="d">Laura</th><th className="d">Foyer</th></tr></thead>
            <tbody>
              <tr><td>Revenus nets mensuels</td><td className="d">{euros(bud.salaryFlo)}</td><td className="d">{euros(bud.salaryLaura)}</td><td className="d">{euros(bud.salaryFlo + bud.salaryLaura)}</td></tr>
              <tr><td>Part des dépenses communes</td><td className="d">{euros(bud.partFlo)} <span className="r-note">({Math.round(bud.rf * 100)} %)</span></td><td className="d">{euros(bud.partLaura)} <span className="r-note">({100 - Math.round(bud.rf * 100)} %)</span></td><td className="d">{euros(bud.communes)}</td></tr>
              <tr><td>Dépenses personnelles</td><td className="d">{euros(bud.persoFlo)}</td><td className="d">{euros(bud.persoLaura)}</td><td className="d">{euros(bud.persoFlo + bud.persoLaura)}</td></tr>
              <tr><td>Épargne mensuelle</td><td className="d">{euros(bud.versFlo)}</td><td className="d">{euros(bud.versLaura)}</td><td className="d">{euros(bud.versFlo + bud.versLaura)}</td></tr>
            </tbody>
            <tfoot><tr><td>Reste à vivre</td><td className="d">{euros(reste('flo'))}</td><td className="d">{euros(reste('laura'))}</td><td className="d">{euros(reste('flo') + reste('laura'))}</td></tr></tfoot>
          </table>
          <p className="r-note">Les dépenses communes sont partagées au prorata des revenus de chacun.</p>
        </section>
        <section>
          <h2>Dépenses prévues</h2>
          <table><thead><tr><th>Poste</th><th>Pour</th><th className="d">Montant</th></tr></thead>
            <tbody>{['commun', 'flo', 'laura'].flatMap((o) => lignes(o).map((x, i) => <tr key={o + i}><td>{x.label}</td><td>{PROPRIOS[o]}</td><td className="d">{euros(n(x.amount))}</td></tr>))}</tbody>
            <tfoot><tr><td colSpan="2">Total</td><td className="d">{euros(bud.total)}</td></tr></tfoot>
          </table>
        </section>
        {comp.length > 0 && (
          <section>
            <h2>Réel contre prévu <span className="r-note">d'après les relevés bancaires</span></h2>
            <table><thead><tr><th>Poste</th><th className="d">Prévu</th><th className="d">Réel</th><th className="d">Écart</th></tr></thead>
              <tbody>{comp.map((x) => <tr key={x.categorie}><td>{x.categorie}</td><td className="d">{x.prevu != null ? euros(x.prevu) : '—'}</td><td className="d">{euros(x.reel)}</td><td className={'d' + (x.depasse ? ' r-rouge' : '')}>{x.prevu != null ? (x.reel - x.prevu > 0 ? '+ ' : '') + euros(x.reel - x.prevu) : ''}</td></tr>)}</tbody>
              <tfoot><tr><td>Total</td><td className="d">{euros(bud.total)}</td><td className="d">{euros(reel)}</td><td className="d">{(reel - bud.total > 0 ? '+ ' : '') + euros(reel - bud.total)}</td></tr></tfoot>
            </table>
          </section>
        )}
        <Placements />
      </>
    );
  } else {
    const bl = bilanAnnee({ releves: data.releves, moisClotures: mois || [], annee: periode, depenses: data.expenses, epargneActuelle: e.total, versCourant: { flo: b.versFlo, laura: b.versLaura }, moisActuel: moisCourant() });
    const lesMois = Array.from({ length: bl.nbMois }, (_, i) => `${periode}-${String(i + 1).padStart(2, '0')}`);
    const revenusAn = lesMois.reduce((t, x) => t + (clos[x] ? n(clos[x].salaryFlo) + n(clos[x].salaryLaura) : n(s.salaryFlo) + n(s.salaryLaura)), 0);
    corps = (
      <>
        <div className="r-chiffres">
          <div><span>Revenus de l'année</span><b>{euros(revenusAn)}</b></div>
          <div><span>Dépensé (relevés)</span><b>{bl.moisCouverts.length ? euros(bl.total) : '—'}</b></div>
          <div><span>Mis de côté</span><b>{euros(bl.verse.total)}</b></div>
          <div><span>Épargne totale</span><b>{euros(bl.evolution?.apres ?? e.total)}</b></div>
        </div>
        <section>
          <h2>Mois par mois</h2>
          <table><thead><tr><th>Mois</th><th className="d">Revenus</th><th className="d">Prévu</th><th className="d">Réel</th><th className="d">Épargne</th></tr></thead>
            <tbody>{lesMois.map((x) => {
              const c = clos[x]; const r = depenseReelle(data.releves, x);
              return <tr key={x}><td>{titreMois(x)}</td><td className="d">{euros(c ? n(c.salaryFlo) + n(c.salaryLaura) : n(s.salaryFlo) + n(s.salaryLaura))}</td><td className="d">{euros(c ? c.total : b.total)}</td><td className="d">{r > 0 ? euros(r) : '—'}</td><td className="d">{c ? euros(c.epargne) : '—'}</td></tr>;
            })}</tbody>
          </table>
          <p className="r-note">Prévu : budget du mois clôturé (sinon budget actuel). Réel : relevés bancaires importés. Épargne : total au moment de la clôture.</p>
        </section>
        {bl.categories.length > 0 && (
          <section>
            <h2>Où est passé l'argent</h2>
            <table><thead><tr><th>Poste</th><th className="d">Total</th><th className="d">Par mois</th><th className="d">Part</th></tr></thead>
              <tbody>{bl.categories.map((c) => <tr key={c.categorie}><td>{c.categorie}</td><td className="d">{euros(c.total)}</td><td className="d">{euros(c.moyenne)}</td><td className="d">{Math.round(c.part * 100)} %</td></tr>)}</tbody>
              <tfoot><tr><td>Total</td><td className="d">{euros(bl.total)}</td><td className="d">{euros(bl.moyenne)}</td><td className="d">100 %</td></tr></tfoot>
            </table>
          </section>
        )}
        <section>
          <h2>Épargne de chacun</h2>
          <table><tbody>
            <tr><td>Flo</td><td className="d">{euros(bl.verse.flo)}</td></tr>
            <tr><td>Laura</td><td className="d">{euros(bl.verse.laura)}</td></tr>
          </tbody><tfoot><tr><td>Total mis de côté en {periode}</td><td className="d">{euros(bl.verse.total)}</td></tr></tfoot></table>
          <p className="r-note">D'après les versements mensuels : placements de chacun et part des versements communs.</p>
        </section>
        <Placements />
      </>
    );
  }
  return createPortal(
    <div className="rapport-fond" role="dialog" aria-label="Aperçu du PDF">
      <div className="rapport-barre">
        <button className="btn-noir" onClick={() => window.print()}>Enregistrer en PDF</button>
        <button className="btn-blanc" onClick={onClose}>Fermer</button>
        <span className="petit muet">Dans la fenêtre qui s'ouvre, choisissez « Enregistrer en PDF » (sur iPhone : Partager, puis Enregistrer dans Fichiers).</span>
      </div>
      <article className="rapport">
        <header>
          <div><div className="r-sur">Budget du foyer · Flo et Laura</div><h1>{type === 'mois' ? titreMois(periode) : `Bilan de l'année ${periode}`}</h1></div>
          <div className="r-note">Édité le {auj}</div>
        </header>
        {corps}
        <footer className="r-note">Document établi à partir de l'appli Budget du foyer. Montants en euros, arrondis à l'euro.</footer>
      </article>
    </div>,
    document.body,
  );
}

function ExportPDF({ data, mois, ouvrir }) {
  const moisDispo = [...new Set([moisCourant(), ...moisReleves(data.releves), ...(mois || []).map((x) => x.month)])].sort().reverse();
  const annees = [...new Set(moisDispo.map((x) => x.slice(0, 4)))];
  const [choix, setChoix] = useState('m:' + moisPrecedent(moisCourant()));
  const valeur = moisDispo.some((x) => 'm:' + x === choix) || annees.some((a) => 'a:' + a === choix) ? choix : 'm:' + moisDispo[0];
  return (
    <div className="carte">
      <div className="titre-ligne"><h2>Exporter en PDF</h2></div>
      <p className="petit muet">Un récapitulatif propre d'un mois ou d'une année : revenus, part de chacun, dépenses prévues et réelles, épargne. Pratique pour la banque ou un dossier de prêt.</p>
      <div className="titre-ligne export-ligne">
        <select className="in" aria-label="Période à exporter" value={valeur} onChange={(ev) => setChoix(ev.target.value)}>
          <optgroup label="Un mois">{moisDispo.map((x) => <option key={x} value={'m:' + x}>{nomMois(x)}</option>)}</optgroup>
          <optgroup label="Une année">{annees.map((a) => <option key={a} value={'a:' + a}>Année {a}</option>)}</optgroup>
        </select>
        <button className="btn-noir" onClick={() => ouvrir(valeur[0] === 'm' ? 'mois' : 'annee', valeur.slice(2))}>Voir et exporter</button>
      </div>
    </div>
  );
}

/* ---------- Bilan de l'année ---------- */
function BilanAnnee({ data, mois, b, e }) {
  const maintenant = moisCourant();
  const annees = [...new Set([
    ...Object.keys(data.releves).map((k) => k.slice(0, 4)),
    ...(mois || []).map((x) => x.month.slice(0, 4)),
  ])].sort().reverse();
  // En janvier, le bilan montre l'année qui vient de se terminer.
  const defaut = maintenant.slice(5, 7) === '01' && annees.includes(String(Number(maintenant.slice(0, 4)) - 1)) ? String(Number(maintenant.slice(0, 4)) - 1) : annees[0];
  const [choix, setChoix] = useState(null);
  const an = choix || defaut;
  const bl = useMemo(() => (an ? bilanAnnee({
    releves: data.releves, moisClotures: mois || [], annee: an, depenses: data.expenses,
    epargneActuelle: e.total, versCourant: { flo: b.versFlo, laura: b.versLaura }, moisActuel: maintenant,
  }) : null), [an, data.releves, mois, data.expenses, e.total, b.versFlo, b.versLaura, maintenant]);
  if (!bl) return null;
  const enCours = an === maintenant.slice(0, 4) && maintenant.slice(5, 7) !== '12';
  const top = bl.categories.slice(0, 6);
  const reste = bl.categories.slice(6).reduce((t, c) => t + c.total, 0);
  const maxCat = Math.max(1, ...top.map((c) => c.total), reste);
  const nomCourt = (m) => libelleMois(m).split(' ')[0];
  const periode = (ms) => (ms.length === 1 ? nomCourt(ms[0]) : `${nomCourt(ms[0])} à ${nomCourt(ms[ms.length - 1])}`);
  return (
    <div className="carte bilan" id="bilan">
      <div className="titre-ligne">
        <h2>Bilan {an}</h2>
        {annees.length > 1
          ? <select className="in petit-select" aria-label="Année du bilan" value={an} onChange={(ev) => setChoix(ev.target.value)}>{annees.map((a) => <option key={a} value={a}>{a}</option>)}</select>
          : <span className="petit muet">{enCours ? `Année en cours, jusqu'à ${nomCourt(maintenant)}` : ''}</span>}
      </div>
      <div className="grille3">
        <div className="carte kpi sombre">
          <div className="lbl">Dépensé en {an}</div>
          <div className="grand">{bl.moisCouverts.length ? <Compteur valeur={bl.total} /> : '—'}</div>
          <div className="petit muet">{bl.moisCouverts.length ? `${bl.moisCouverts.length} mois de relevés · ${euros(bl.moyenne)} par mois en moyenne` : 'Aucun relevé importé pour cette année'}</div>
        </div>
        <div className="carte kpi">
          <div className="lbl">Mis de côté en {an}</div>
          <div className="grand c-vert"><Compteur valeur={bl.verse.total} /></div>
          <div className="petit muet">D'après les versements mensuels{enCours ? `, de janvier à ${nomCourt(maintenant)}` : ''}</div>
        </div>
        <div className="carte kpi">
          <div className="lbl">Épargne totale</div>
          <div className="grand"><Compteur valeur={bl.evolution ? bl.evolution.apres : e.total} /></div>
          <div className="petit muet">{bl.evolution && Math.abs(bl.evolution.gain) >= 1
            ? <><span className={bl.evolution.gain >= 0 ? 'c-vert' : 'c-rouge'}>{bl.evolution.gain >= 0 ? '+ ' : '− '}{euros(Math.abs(bl.evolution.gain))}</span> depuis {nomCourt(bl.evolution.depuis)}</>
            : 'Clôturez les mois pour suivre son évolution'}</div>
        </div>
      </div>

      <div className="bilan-blocs">
        <div className="bilan-bloc">
          <h3>Ce que chacun a épargné</h3>
          {[['flo', 'Flo'], ['laura', 'Laura']].map(([k, nom]) => (
            <div className="barre-ligne" key={k}>
              <div className="titre-ligne petit"><b className={'c-' + k}>{nom}</b><b>{euros(bl.verse[k])}</b></div>
              <div className="jauge"><div style={{ width: (bl.verse.total > 0 ? (bl.verse[k] / bl.verse.total) * 100 : 0) + '%', background: `var(--${k})` }} /></div>
            </div>
          ))}
          <p className="petit muet">Ses placements à lui ou à elle, plus sa part des versements communs (au prorata des salaires).</p>
        </div>

        <div className="bilan-bloc">
          <h3>Où est passé l'argent</h3>
          {top.length === 0 && <p className="petit muet">Importez des relevés dans Relevés pour voir la répartition.</p>}
          {top.map((c) => (
            <div className="barre-ligne" key={c.categorie}>
              <div className="titre-ligne petit"><span className="avec-ico"><IconeCat label={c.categorie} />{c.categorie}</span><span><b>{euros(c.total)}</b> <span className="muet">· {Math.round(c.part * 100)} %</span></span></div>
              <div className="jauge fine"><div style={{ width: (c.total / maxCat) * 100 + '%', background: 'var(--flo)' }} /></div>
            </div>
          ))}
          {reste > 0 && <div className="titre-ligne petit muet"><span>Autres postes</span><span>{euros(reste)}</span></div>}
          {bl.plusCher && bl.moisComplets > 1 && <p className="petit muet">Mois le plus cher : <b>{nomCourt(bl.plusCher.mois)}</b>, {euros(bl.plusCher.total)}.</p>}
        </div>

        <div className="bilan-bloc">
          <h3>Les plus grosses hausses</h3>
          {bl.hausses.length > 0 ? bl.hausses.map((h) => (
            <div className="titre-ligne petit bilan-hausse" key={h.categorie}>
              <span className="avec-ico"><IconeCat label={h.categorie} /><span className="pile serre"><b>{h.categorie}</b><span className="muet">{euros(h.avant)} → {euros(h.apres)} par mois</span></span></span>
              <b className="c-rouge">+ {euros(h.ecart)}</b>
            </div>
          )) : (
            <p className="petit muet">{bl.moisComplets < 4 ? 'Il faut au moins 4 mois de relevés pour comparer le début et la fin de l\'année.' : 'Aucune hausse notable : les dépenses sont restées stables.'}</p>
          )}
          {bl.hausses.length > 0 && <p className="petit muet">Dépense moyenne par mois : {periode(bl.hausses[0].debut)}, puis {periode(bl.hausses[0].fin)}.</p>}
          {bl.depassements.length > 0 && (
            <>
              <h3 className="bilan-sous">Au-dessus du budget sur l'année</h3>
              {bl.depassements.map((d) => (
                <div className="titre-ligne petit" key={d.categorie}><span>{d.categorie}</span><span><b className="c-rouge">+ {euros(d.ecart)}</b> <span className="muet">sur {euros(d.prevu)} prévus</span></span></div>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- Évolution sur 12 mois ---------- */
function douzeMois() {
  const out = [];
  let m = moisCourant();
  for (let i = 0; i < 12; i++) { out.unshift(m); m = moisPrecedent(m); }
  return out;
}

function Evolution({ mois, releves }) {
  const axe = douzeMois();
  const clos = Object.fromEntries((mois || []).map((x) => [x.month, x]));
  const prevu = axe.map((m) => clos[m]?.total ?? null);
  const reel = axe.map((m) => { const v = depenseReelle(releves, m); return v > 0 ? v : null; });
  const epargneMois = axe.map((m) => clos[m]?.epargne ?? null);
  const vide = (l) => l.every((v) => v == null);
  return (
    <div className="carte">
      <div className="titre-ligne"><h2>Évolution sur 12 mois</h2><span className="petit muet">{nomMois(axe[0])} à {nomMois(axe[11])}</span></div>
      {vide(prevu) && vide(reel) && vide(epargneMois)
        ? <p className="muet">Les courbes se rempliront au fil des mois clôturés et des relevés importés.</p>
        : (
          <div className="grille2">
            <Courbe titre="Dépenses du mois" axe={axe} series={[
              { nom: 'Prévu (budget clôturé)', couleur: 'var(--muet2)', valeurs: prevu, pointille: true },
              { nom: 'Réel (relevés)', couleur: 'var(--flo)', valeurs: reel },
            ]} />
            <Courbe titre="Épargne totale" axe={axe} series={[{ nom: 'Épargne', couleur: 'var(--vert)', valeurs: epargneMois }]} />
          </div>
        )}
    </div>
  );
}

function arrondiHaut(v) {
  if (v <= 0) return 100;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((k) => k * p).find((x) => x >= v);
}
const court = (v) => (Math.abs(v) >= 10000 ? Math.round(v / 1000) + ' k' : Math.round(v).toLocaleString('fr-FR'));

function Courbe({ titre, axe, series }) {
  const [vu, setVu] = useState(null);
  const etroit = typeof window !== 'undefined' && window.innerWidth < 720;
  const L = etroit ? 340 : 600, H = etroit ? 200 : 220, g = 44, d = 10, h = 14, bas = 28;
  const pas = etroit ? 3 : 2;
  const max = arrondiHaut(Math.max(0, ...series.flatMap((x) => x.valeurs.filter((v) => v != null))));
  const X = (i) => g + (i * (L - g - d)) / (axe.length - 1);
  const Y = (v) => h + (1 - v / max) * (H - h - bas);
  const segments = (vals) => {
    const out = []; let cur = [];
    vals.forEach((v, i) => { if (v == null) { if (cur.length) out.push(cur); cur = []; } else cur.push([X(i), Y(v)]); });
    if (cur.length) out.push(cur);
    return out;
  };
  const libMois = (m) => new Date(m + '-01T12:00:00').toLocaleDateString('fr-FR', { month: 'short' });
  return (
    <figure className="courbe">
      <figcaption className="titre-ligne">
        <b>{titre}</b>
        {series.length > 1 && (
          <span className="legende-ligne petit">
            {series.map((x) => <span key={x.nom}><i className={x.pointille ? 'pointille' : ''} style={{ borderColor: x.couleur }} />{x.nom}</span>)}
          </span>
        )}
      </figcaption>
      <div className="courbe-zone" onMouseLeave={() => setVu(null)}>
        <svg viewBox={`0 0 ${L} ${H}`} role="img" aria-label={titre + ' : ' + series.map((x) => x.nom + ' ' + x.valeurs.map((v, i) => v == null ? '' : `${nomMois(axe[i])} ${euros(v)}`).filter(Boolean).join(', ')).join(' ; ')}>
          {[0, 0.5, 1].map((k) => (
            <g key={k}>
              <line x1={g} x2={L - d} y1={Y(max * k)} y2={Y(max * k)} stroke="var(--ligne)" strokeWidth="1" />
              <text x={g - 6} y={Y(max * k) + 4} textAnchor="end" className="axe-txt">{court(max * k)}</text>
            </g>
          ))}
          {axe.map((m, i) => (i % pas === 0 || i === axe.length - 1) && <text key={m} x={X(i)} y={H - 8} textAnchor="middle" className="axe-txt mois-txt">{libMois(m)}</text>)}
          {vu != null && <line x1={X(vu)} x2={X(vu)} y1={h} y2={H - bas} stroke="var(--muet2)" strokeWidth="1" />}
          {series.map((x) => (
            <g key={x.nom}>
              {segments(x.valeurs).map((pts, j) => (
                <polyline key={j} points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke={x.couleur} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" strokeDasharray={x.pointille ? '6 5' : undefined} />
              ))}
              {x.valeurs.map((v, i) => v != null && (
                <circle key={i} cx={X(i)} cy={Y(v)} r={vu === i ? 6 : 4} fill={x.couleur} stroke="var(--carte)" strokeWidth="2" />
              ))}
            </g>
          ))}
          {axe.map((m, i) => (
            <rect key={m} x={X(i) - (L - g - d) / 22} y={0} width={(L - g - d) / 11} height={H} fill="transparent"
              onMouseEnter={() => setVu(i)} onClick={() => setVu(i)} />
          ))}
        </svg>
        {vu != null && (
          <div className="bulle" style={{ left: (X(vu) / L) * 100 + '%', transform: X(vu) > L / 2 ? 'translateX(calc(-100% - 10px))' : 'translateX(10px)' }} role="status">
            <b>{nomMois(axe[vu])}</b>
            {series.map((x) => <span key={x.nom}><i style={{ background: x.couleur }} />{x.nom} : {x.valeurs[vu] == null ? '—' : euros(x.valeurs[vu])}</span>)}
          </div>
        )}
      </div>
      <details className="petit">
        <summary>Voir en tableau</summary>
        <table className="table-simple">
          <thead><tr><th>Mois</th>{series.map((x) => <th key={x.nom}>{x.nom}</th>)}</tr></thead>
          <tbody>{axe.map((m, i) => <tr key={m}><td>{nomMois(m)}</td>{series.map((x) => <td key={x.nom}>{x.valeurs[i] == null ? '—' : euros(x.valeurs[i])}</td>)}</tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}

/* ---------- Premier lancement ---------- */
function Demarrage({ actions, onLogout }) {
  const [err, setErr] = useState('');
  const importer = async (ev) => {
    const f = ev.target.files?.[0];
    if (!f) return;
    try { await actions.remplacerTout(lireFichier(await f.text())); } catch (x) { setErr(x.message || 'Import impossible.'); }
  };
  return (
    <main className="auth"><div className="auth-carte">
      <h1>Bienvenue !</h1>
      <p className="muet">Le budget du foyer est vide. Importez le fichier de départ préparé à partir de votre Excel, ou commencez de zéro.</p>
      <label className="btn-noir fichier">Importer le fichier de départ<input type="file" accept="application/json,.json" onChange={importer} /></label>
      <button className="btn-blanc" onClick={() => actions.remplacerTout(foyerVide()).catch((x) => setErr(x.message))}>Commencer de zéro</button>
      {err && <p className="erreur" role="alert">{err}</p>}
      <button className="lien" onClick={onLogout}>Se déconnecter</button>
    </div></main>
  );
}
