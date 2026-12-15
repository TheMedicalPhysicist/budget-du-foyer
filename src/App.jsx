import { useEffect, useMemo, useState } from 'react';
import { collection, doc, getDocs, setDoc } from 'firebase/firestore';
import { db } from './firebase.js';
import { useFoyer } from './useFoyer.js';
import { foyerVide, lireFichier } from './lib/donnees.js';
import {
  n, budget, epargne, maison, objectifApport, projection, valeurFuture, partage, euros, pct,
} from './lib/calculs.js';
import { TYPES, analyser, progressionObjectifs } from './lib/placements.js';
import {
  lireCSV, categoriser, reelContrePrevu, motCle, fusionner, opsDuMois, moisReleves, depenseReelle, aPurger,
} from './lib/releves.js';
import { cleReleve } from './lib/donnees.js';
import { lireTheme, choisirTheme } from './theme.js';

const PROPRIOS = { commun: 'Commun', flo: 'Flo', laura: 'Laura' };
const ONGLETS = [
  ['budget', 'Budget', 'M4 6h16M4 12h16M4 18h10'],
  ['epargne', 'Épargne', 'M12 3v18M7 8h7.5a2.5 2.5 0 0 1 0 5H9.5a2.5 2.5 0 0 0 0 5H17'],
  ['maison', 'Maison', 'M3 11l9-7 9 7M5 10v10h14V10'],
  ['projets', 'Projets', 'M4 19V9M10 19V5M16 19v-7M22 19H2'],
  ['releves', 'Relevés', 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6'],
  ['historique', 'Historique', 'M12 7v5l3 2M3 12a9 9 0 1 0 3-6.7M3 4v4h4'],
];
const moisCourant = () => {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
};
const moisPrecedent = (m) => {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(y, mo - 2, 1);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
};
const THEMES = [['auto', 'Auto'], ['clair', 'Clair'], ['sombre', 'Sombre']];
const nomMois = (m) => {
  const [y, mo] = m.split('-').map(Number);
  return new Date(y, mo - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
};

function Icone({ d, taille = 20 }) {
  return (
    <svg aria-hidden="true" width={taille} height={taille} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
  );
}
const centimes = (v) => n(v).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const POUBELLE = 'M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14';

export default function App({ user, onLogout }) {
  const { data, auteur, meta, erreur, actions } = useFoyer(user);
  const cleMode = 'budget-mode-' + (user?.email || 'x');
  const [detail, setDetail] = useState(() => localStorage.getItem(cleMode) === 'detail');
  const [onglet, setOnglet] = useState('budget');
  const [toast, setToast] = useState(null);
  const [theme, setTheme] = useState(lireTheme);
  const [mois, setMois] = useState(null); // mois clôturés
  const [rappelMasque, setRappelMasque] = useState(() => localStorage.getItem('budget-rappel') || '');
  const chargerMois = async () => {
    try {
      const snap = await getDocs(collection(db, 'foyer', 'principal', 'mois'));
      setMois(snap.docs.map((d) => d.data()).sort((a, c) => a.month.localeCompare(c.month)));
    } catch { setMois([]); }
  };
  const aDesDonnees = Boolean(data);
  useEffect(() => { if (aDesDonnees) chargerMois(); }, [aDesDonnees]); // eslint-disable-line
  useEffect(() => { localStorage.setItem(cleMode, detail ? 'detail' : 'simple'); }, [detail, cleMode]);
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
  ctx.cloturerMois = aCloturer;

  const etat = meta.enAttente ? 'enregistrement' : meta.horsCache ? 'ok' : 'horsligne';
  const statut = { ok: 'Synchronisé', enregistrement: 'Enregistrement…', horsligne: 'Hors ligne : enregistré sur cet appareil' }[etat];
  const derniere = auteur?.at && auteur?.by
    ? `Dernière modification : ${auteur.by === user?.email ? 'vous' : auteur.by.split('@')[0]}, ${auteur.at.toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
    : '';

  return (
    <div className="page">
      <header className="entete">
        <div className="pile serre">
          <div className="surtitre">{new Date().toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</div>
          <h1>Budget du foyer</h1>
          <div className="muet petit" aria-live="polite"><span className={'pastille ' + etat}>{statut}</span>{derniere && ' · ' + derniere}</div>
        </div>
        <div className="entete-droite">
          <div className="segment" role="group" aria-label="Niveau de détail">
            <button aria-pressed={!detail} onClick={() => setDetail(false)}>Vue simple</button>
            <button aria-pressed={detail} onClick={() => setDetail(true)}>Vue détaillée</button>
          </div>
          <label className="theme">
            <span className="petit muet">Thème</span>
            <select className="in" value={theme} onChange={(ev) => { setTheme(ev.target.value); choisirTheme(ev.target.value); }}>
              {THEMES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <div className="compte">
            <span className="petit muet">{user?.email}</span>
            <button className="btn-blanc" onClick={onLogout}>Déconnexion</button>
          </div>
        </div>
      </header>

      {erreur && <p className="bandeau erreur" role="alert">{erreur}</p>}
      {rappel && (
        <div className="bandeau rappel" role="status">
          <span>Pensez à clôturer <b>{nomMois(rappel)}</b> pour le garder dans l'historique.</span>
          <span className="rappel-actions">
            <button className="btn-noir" onClick={() => setOnglet('historique')}>Clôturer maintenant</button>
            <button className="lien" onClick={() => { localStorage.setItem('budget-rappel', rappel); setRappelMasque(rappel); }}>Plus tard</button>
          </span>
        </div>
      )}

      <nav className="onglets" aria-label="Sections">
        {ONGLETS.map(([k, label, ic]) => (
          <button key={k} aria-current={onglet === k ? 'page' : undefined} className={onglet === k ? 'actif' : ''} onClick={() => setOnglet(k)}>
            <Icone d={ic} /><span>{label}</span>
          </button>
        ))}
      </nav>

      <section className="kpis" aria-label="Résumé">
        <Kpi titre="Revenus du foyer" valeur={euros(b.revenus)} sous={`Flo ${pct(b.rf)} · Laura ${pct(1 - b.rf)}`} />
        <Kpi titre="Dépenses du mois" valeur={euros(b.total)} sous={`dont ${euros(b.communes)} en commun`} />
        <Kpi titre="Épargne totale" valeur={euros(e.total)} sous={`+ ${euros(e.mensuel)} versés par mois`} couleur="var(--vert)" />
        <Kpi titre="Objectif maison" valeur={Math.round(o.pct) + ' %'} sous={`de l'apport de ${euros(m.apport)}`} sombre />
      </section>

      <main>
        {onglet === 'budget' && <Budget {...ctx} />}
        {onglet === 'epargne' && <Epargne {...ctx} />}
        {onglet === 'maison' && <Maison {...ctx} />}
        {onglet === 'projets' && <Projets {...ctx} />}
        {onglet === 'releves' && <Releves {...ctx} />}
        {onglet === 'historique' && <Historique {...ctx} />}
      </main>

      {toast && (
        <div className="toast" role="status">
          <span>{toast.texte}</span>
          {toast.action && <button onClick={() => { toast.action(); setToast(null); }}>Annuler</button>}
        </div>
      )}
    </div>
  );
}

function Kpi({ titre, valeur, sous, couleur, sombre }) {
  return (
    <div className={'carte kpi' + (sombre ? ' sombre' : '')}>
      <div className="lbl">{titre}</div>
      <div className="grand" style={couleur ? { color: couleur } : undefined}>{valeur}</div>
      <div className="petit muet">{sous}</div>
    </div>
  );
}

function Champ({ id, label, ...p }) {
  return (
    <div className="pile serre">
      <label htmlFor={id} className="lbl">{label}</label>
      <input id={id} className="in" {...p} />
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

  return (
    <div className="pile large">
      <div className="grille2">
        <div className="carte"><Champ id="sal-flo" label="Salaire net de Flo (€/mois)" type="number" min="0" inputMode="decimal" value={s.salaryFlo} onChange={setReglage('salaryFlo')} /></div>
        <div className="carte"><Champ id="sal-laura" label="Salaire net de Laura (€/mois)" type="number" min="0" inputMode="decimal" value={s.salaryLaura} onChange={setReglage('salaryLaura')} /></div>
      </div>

      <div className="carte">
        <div className="titre-ligne"><h2>Qui paie quoi ce mois-ci</h2><span className="petit muet">En 50/50, chacun paierait {euros(b.communes / 2)}</span></div>
        <div className="partage" role="img" aria-label={`Flo paie ${euros(b.partFlo)}, Laura paie ${euros(b.partLaura)}`}>
          <div className="part flo" style={{ width: b.rf * 100 + '%' }}>Flo · {euros(b.partFlo)}</div>
          <div className="part laura">Laura · {euros(b.partLaura)}</div>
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
          <div className="tableau" style={{ '--cols': '2.2fr 1fr 1.1fr 0.9fr 0.9fr 44px' }}>
            <div className="ligne tete"><span>Dépense</span><span className="d">Montant</span><span>Pour qui</span><span className="d c-flo">Flo</span><span className="d c-laura">Laura</span><span /></div>
            {lignes.map((x) => {
              const p = partage(x.amount, x.owner, b.rf);
              return (
                <div className="ligne" key={x.id}>
                  <input className="in cellule" aria-label="Nom de la dépense" value={x.label} maxLength={120} onChange={L.maj(x.id, 'label')} />
                  <label className="mobile-lbl"><span>Montant</span><input className="in cellule d gras" type="number" min="0" inputMode="decimal" aria-label="Montant en euros" value={x.amount} onChange={L.maj(x.id, 'amount')} /></label>
                  <SelectProprio label="Pour qui" value={x.owner} onChange={L.maj(x.id, 'owner')} />
                  <span className="d c-flo" data-lbl="Flo">{euros(p.flo)}</span>
                  <span className="d c-laura" data-lbl="Laura">{euros(p.laura)}</span>
                  <BoutonSuppr label={x.label} onClick={() => L.supprimer(x)} />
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
                  <div className="titre-ligne petit"><span>{x.label}</span><span className="muet">{euros(x.v)} · {b.communes > 0 ? Math.round((x.v / b.communes) * 100) : 0} %</span></div>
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
      <div className="titre-ligne reste"><span>Reste à vivre</span><span className={'grand c-' + cls}>{euros(reste)}</span></div>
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
function Epargne({ data, s, e, detail, liste, actions, setReglage }) {
  const L = liste('savings');
  const cartes = [['flo', 'Épargne de Flo', 'var(--flo)'], ['laura', 'Épargne de Laura', 'var(--laura-fonce)'], ['commun', 'Épargne commune', 'var(--vert)']];
  const infos = data.savings.map((x) => ({ x, a: analyser(x, s.inflation) }));
  const choisirType = (x) => (ev) => {
    const t = ev.target.value;
    actions.champ('savings', x.id, 'type', t);
    if (!n(x.rate) && TYPES[t].taux) actions.champ('savings', x.id, 'rate', TYPES[t].taux);
  };
  const cols = detail ? '1.5fr 1.1fr 0.9fr 1fr 0.7fr 0.9fr 0.8fr 0.8fr 44px' : '1.5fr 1.1fr 0.9fr 1fr 0.7fr 0.9fr 44px';
  const reelMoyen = (1 + e.tauxNet) / (1 + n(s.inflation) / 100) - 1;
  return (
    <div className="pile large">
      <div className="grille3">
        {cartes.map(([k, t, c]) => {
          const x = e.parProprio[k];
          const part = e.total > 0 ? (x.total / e.total) * 100 : 0;
          return (
            <div className="carte kpi" key={k}>
              <div className="lbl">{t}</div>
              <div className="grand" style={{ color: c }}>{euros(x.total)}</div>
              <div className="petit muet">{Math.round(part)} % de l'épargne · + {euros(x.mensuel)}/mois</div>
              <div className="jauge"><div style={{ width: part + '%', background: c }} /></div>
            </div>
          );
        })}
      </div>
      <div className="carte">
        <div className="titre-ligne"><h2>Épargne et placements</h2><span className="petit muet">Rendement moyen {pct(e.taux, 2)} brut, {pct(e.tauxNet, 2)} net</span></div>
        {data.exampleSavings && <p className="bandeau info">Montants d'exemple, remplacez-les par les vôtres.</p>}
        <p className="petit muet">Choisissez le type de chaque placement : l'appli connaît son plafond et sa fiscalité. Le PEA et le compte-titres n'ont pas de taux garanti, le taux est une hypothèse.</p>
        <div className="tableau" style={{ '--cols': cols }}>
          <div className="ligne tete"><span>Placement</span><span>Type</span><span>À qui</span><span className="d">Solde</span><span className="d">Taux %</span><span className="d">Versé/mois</span>{detail && <><span className="d">Net</span><span className="d">Réel</span></>}<span /></div>
          {infos.map(({ x, a }) => (
            <div className="ligne" key={x.id}>
              <input className="in cellule" aria-label="Nom du placement" value={x.label} maxLength={120} onChange={L.maj(x.id, 'label')} />
              <select className="in cellule" aria-label="Type de placement" value={a.type} onChange={choisirType(x)}>
                {Object.entries(TYPES).map(([k, t]) => <option key={k} value={k}>{t.nom}</option>)}
              </select>
              <SelectProprio label="À qui" value={x.owner} onChange={L.maj(x.id, 'owner')} />
              <label className="mobile-lbl"><span>Solde</span><input className="in cellule d gras" type="number" min="0" inputMode="decimal" aria-label="Solde en euros" value={x.balance} onChange={L.maj(x.id, 'balance')} /></label>
              <label className="mobile-lbl"><span>Taux %</span><input className="in cellule d" type="number" min="0" step="0.1" inputMode="decimal" aria-label="Taux annuel brut en %" value={x.rate} onChange={L.maj(x.id, 'rate')} /></label>
              <label className="mobile-lbl"><span>Versé/mois</span><input className="in cellule d" type="number" min="0" inputMode="decimal" aria-label="Versement mensuel" value={x.monthly} onChange={L.maj(x.id, 'monthly')} /></label>
              {detail && <span className="d" data-lbl="Net">{pct(a.net, 2)}</span>}
              {detail && <span className={'d gras ' + (a.reel < 0 ? 'c-rouge' : 'c-vert')} data-lbl="Après inflation">{pct(a.reel, 2)}</span>}
              <BoutonSuppr label={x.label} onClick={() => L.supprimer(x)} />
            </div>
          ))}
          <div className="ligne pied"><span>Total</span><span /><span /><span className="d">{euros(e.total)}</span><span className="d">{pct(e.taux, 2)}</span><span className="d">{euros(e.mensuel)}</span>{detail && <><span className="d">{pct(e.tauxNet, 2)}</span><span className={'d ' + (reelMoyen < 0 ? 'c-rouge' : 'c-vert')}>{pct(reelMoyen, 2)}</span></>}<span /></div>
        </div>
        <button className="ajout" onClick={() => L.ajouter({ label: 'Nouveau placement', type: 'livretA', owner: 'commun', balance: 0, rate: TYPES.livretA.taux, monthly: 0 })}>+ Ajouter un placement</button>
      </div>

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

const dureeMois = (m) => (m < 12 ? `${m} mois` : `${Math.floor(m / 12)} an${m >= 24 ? 's' : ''}${m % 12 ? ' et ' + (m % 12) + ' mois' : ''}`);

/* ---------- Maison ---------- */
function Maison({ s, b, e, m, o, detail, setReglage }) {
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
      </div>
    </div>
  );
}

/* ---------- Projets ---------- */
function Projets({ data, s, e, m, annee, detail, liste }) {
  const L = liste('projects');
  const proj = useMemo(() => projection({
    epargneTotale: e.total, mensuel: e.mensuel, taux: e.tauxNet, projets: data.projects,
    anneeActuelle: annee, maisonAnnee: s.houseYear, apport: m.apport,
  }), [e.total, e.mensuel, e.tauxNet, data.projects, annee, s.houseYear, m.apport]);
  const objectifs = progressionObjectifs(proj, data.projects, { apport: m.apport, annee: s.houseYear });
  const max = Math.max(1, ...proj.map((p) => Math.abs(p.solde)));
  return (
    <div className="pile large">
      <div className="carte">
        <div className="titre-ligne"><h2>Notre épargne sur 10 ans</h2><span className="petit muet">Avec {euros(e.mensuel)} versés par mois et {pct(e.tauxNet, 2)} de rendement net</span></div>
        <div className="graphe" role="img" aria-label={proj.map((p) => `${p.annee} : ${euros(p.solde)}`).join(', ')}>
          {proj.map((p) => (
            <div className="col" key={p.annee}>
              <span className="val">{Math.abs(p.solde) >= 1000 ? Math.round(p.solde / 1000) + ' k' : Math.round(p.solde)}</span>
              <div className={'baton ' + (p.solde < 0 ? 'neg' : p.evenements.length ? 'evt' : '')} style={{ height: Math.max(2, (Math.abs(p.solde) / max) * 100) + '%' }} />
            </div>
          ))}
        </div>
        <div className="graphe-axe">
          {proj.map((p) => <div key={p.annee}>{p.annee}<span>{p.evenements.join(', ')}</span></div>)}
        </div>
        <p className="petit muet"><span className="carre vert" /> Épargne <span className="carre orange" /> Année avec un projet <span className="carre rouge" /> L'épargne ne suffit pas</p>
      </div>
      <div className="carte">
        <div className="titre-ligne"><h2>Où en sont nos objectifs</h2><span className="petit muet">Financés dans l'ordre des années, avec l'épargne prévue</span></div>
        {objectifs.length === 0 && <p className="muet">Ajoutez un projet avec un coût pour suivre sa progression.</p>}
        <div className="objectifs">
          {objectifs.map((x, i) => (
            <div className="objectif" key={i}>
              <div className="titre-ligne petit"><b>{x.label}</b><span className="muet">{euros(x.cout)} · {x.annee}</span></div>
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
          <div className="tableau" style={{ '--cols': '2fr 1fr 0.8fr 44px' }}>
            <div className="ligne tete"><span>Projet</span><span className="d">Coût</span><span className="d">Année</span><span /></div>
            {data.projects.map((x) => (
              <div className="ligne" key={x.id}>
                <input className="in cellule" aria-label="Nom du projet" value={x.label} maxLength={120} onChange={L.maj(x.id, 'label')} />
                <label className="mobile-lbl"><span>Coût</span><input className="in cellule d gras" type="number" min="0" inputMode="decimal" aria-label="Coût en euros" value={x.cost} onChange={L.maj(x.id, 'cost')} /></label>
                <label className="mobile-lbl"><span>Année</span><input className="in cellule d" type="number" min="2000" max="2100" aria-label="Année" value={x.year} onChange={L.maj(x.id, 'year')} /></label>
                <BoutonSuppr label={x.label} onClick={() => L.supprimer(x)} />
              </div>
            ))}
            <div className="ligne pied"><span>Apport maison</span><span className="d">{euros(m.apport)}</span><span className="d">{n(s.houseYear)}</span><span /></div>
          </div>
          <button className="ajout" onClick={() => L.ajouter({ label: 'Nouveau projet', cost: 0, year: annee + 2 })}>+ Ajouter un projet</button>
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

/* ---------- Relevés bancaires ---------- */
const AUTRES_CATS = ['Revenus', 'Virements internes', 'Autres dépenses'];

function Releves({ data, detail, actions, setToast }) {
  const [compte, setCompte] = useState('commun');
  const [apercu, setApercu] = useState(null);
  const [erreurCSV, setErreurCSV] = useState('');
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
    try {
      const brut = await f.arrayBuffer();
      let texte = new TextDecoder('utf-8').decode(brut);
      if (texte.includes('\uFFFD')) texte = new TextDecoder('windows-1252').decode(brut); // vieux exports bancaires
      const ops = lireCSV(texte).map((o) => ({ ...o, categorie: categoriser(o, postes, regles) }));
      setApercu({ ops, compte, fichier: f.name });
    } catch (x) { setErreurCSV(x.message || 'Fichier illisible.'); }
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
    const maj = Object.fromEntries(Object.entries(parMois).map(([k, ops]) => [k, fusionner(data.releves[k]?.ops, ops)]));
    actions.releves(maj, aPurger({ ...data.releves, ...maj }));
    setToast({ texte: `${apercu.ops.length} opérations enregistrées sur ${Object.keys(maj).length} mois.` });
    setChoix(Object.keys(maj).sort().pop().slice(0, 7));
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
      <div className="carte">
        <h2>Importer un relevé bancaire</h2>
        <p className="petit muet">
          Dans l'espace client de votre banque, téléchargez vos opérations au format CSV (ou « Excel / tableur » en .csv), puis choisissez le fichier ici.
          L'appli range chaque opération dans un poste du budget. Corrigez si besoin : elle retient vos choix pour la suite.
          Le fichier reste sur votre appareil, seules les opérations sont enregistrées.
        </p>
        <div className="titre-ligne" style={{ justifyContent: 'flex-start' }}>
          <label className="pile serre"><span className="lbl">Compte</span>
            <select className="in" value={compte} onChange={(ev) => setCompte(ev.target.value)}>
              <option value="commun">Compte commun</option><option value="flo">Compte de Flo</option><option value="laura">Compte de Laura</option>
            </select>
          </label>
          <label className="btn-noir fichier" style={{ alignSelf: 'flex-end' }}>Choisir le fichier CSV<input type="file" accept=".csv,text/csv,text/plain" onChange={lire} /></label>
        </div>
        {erreurCSV && <p className="bandeau erreur" role="alert">{erreurCSV}</p>}
      </div>

      {apercu && (
        <div className="carte">
          <div className="titre-ligne">
            <h2>Vérifier avant d'enregistrer</h2>
            <span className="petit muet">{apercu.fichier} · {PROPRIOS[apercu.compte] === 'Commun' ? 'compte commun' : 'compte de ' + PROPRIOS[apercu.compte]} · {apercu.ops.length} opérations</span>
          </div>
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
                  <span className={x.depasse ? 'c-rouge gras' : ''}>{x.depasse && '⚠ '}{x.categorie}</span>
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
          <details>
            <summary className="gras">Voir les {ops.length} opérations</summary>
            <ListeOps ops={ops} categories={categories} onChange={changerStocke} />
            <div className="titre-ligne" style={{ justifyContent: 'flex-start' }}>
              {relevesDuMois.map((k) => <button key={k} className="btn-blanc" onClick={() => supprimerReleve(k)}>Supprimer le relevé {k.endsWith('commun') ? 'commun' : 'de ' + PROPRIOS[k.slice(8)]}</button>)}
            </div>
          </details>
        </div>
      )}

      {(detail || data.regles.length > 0) && (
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
          <span className="libelle">{o.libelle}</span>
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
function Historique({ data, b, e, user, setToast, detail, actions, mois, chargerMois: charger, cloturerMois }) {
  const [choisi, setChoisi] = useState(null);
  const [occupe, setOccupe] = useState(false);
  const col = collection(db, 'foyer', 'principal', 'mois');
  // Mois à clôturer : celui du rappel (le mois dernier, s'il a été oublié), sinon le mois en cours.
  const courant = cloturerMois || moisCourant();
  const cloturer = async () => {
    if (mois?.some((x) => x.month === courant) && !window.confirm(`${nomMois(courant)} est déjà clôturé. Remplacer par les chiffres actuels ?`)) return;
    setOccupe(true);
    const snap = {
      month: courant, createdAt: new Date().toISOString(), createdBy: user?.email || '',
      salaryFlo: n(data.settings.salaryFlo), salaryLaura: n(data.settings.salaryLaura),
      communes: b.communes, partFlo: b.partFlo, partLaura: b.partLaura, persoFlo: b.persoFlo, persoLaura: b.persoLaura,
      total: b.total, epargne: e.total, versements: e.mensuel, reel: depenseReelle(data.releves, courant),
      expenses: data.expenses.map((x) => ({ id: x.id, label: x.label, amount: n(x.amount), owner: x.owner })),
    };
    try {
      await setDoc(doc(col, courant), snap);
      setToast({ texte: `${nomMois(courant)} est enregistré dans l'historique.` });
      charger();
    } catch { setToast({ texte: "La clôture n'a pas fonctionné. Réessayez." }); }
    setOccupe(false);
  };
  const exporter = () => {
    const { exampleSavings, settings, expenses, savings, projects, regles, releves } = data;
    const blob = new Blob([JSON.stringify({ exampleSavings, settings, expenses, savings, projects, regles, releves }, null, 2)], { type: 'application/json' });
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
            <div className="graphe histo" role="img" aria-label={mois.map((x) => `${nomMois(x.month)} : ${euros(x.total)} de dépenses`).join(', ')}>
              {mois.map((x) => (
                <button className={'col' + (choisi === x.month ? ' choisi' : '')} key={x.month} onClick={() => setChoisi(x.month)} aria-label={`Voir ${nomMois(x.month)}`}>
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
            <p className="petit muet"><span className="carre" style={{ background: 'var(--encre)' }} /> Commun <span className="carre" style={{ background: 'var(--flo)' }} /> Perso Flo <span className="carre" style={{ background: 'var(--laura)' }} /> Perso Laura</p>
            <div className="tableau" style={{ '--cols': detail ? '1.3fr 1fr 1fr 1fr 1fr' : '1.3fr 1fr 1fr 1fr' }}>
              <div className="ligne tete"><span>Mois</span><span className="d">Commun</span><span className="d c-flo">Flo</span><span className="d c-laura">Laura</span>{detail && <span className="d c-vert">Épargne</span>}</div>
              {[...mois].reverse().map((x) => (
                <button className="ligne cliquable" key={x.month} onClick={() => setChoisi(x.month)}>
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
      <div className="carte">
        <h2>Sauvegarde</h2>
        <p className="petit muet">Téléchargez une copie de vos données, ou remplacez-les par un fichier de sauvegarde.</p>
        <div className="titre-ligne" style={{ justifyContent: 'flex-start' }}>
          <button className="btn-blanc" onClick={exporter}>Télécharger une sauvegarde</button>
          <label className="btn-blanc fichier">Importer un fichier<input type="file" accept="application/json,.json" onChange={importer} /></label>
        </div>
      </div>
      {sel && (
        <div className="carte">
          <div className="titre-ligne"><h2>{nomMois(sel.month)}</h2><span className="petit muet">Clôturé par {sel.createdBy?.split('@')[0]} le {new Date(sel.createdAt).toLocaleDateString('fr-FR')}</span></div>
          <div className="grille3">
            <Kpi titre="Revenus" valeur={euros(sel.salaryFlo + sel.salaryLaura)} sous={`Flo ${euros(sel.salaryFlo)} · Laura ${euros(sel.salaryLaura)}`} />
            <Kpi titre="Dépenses" valeur={euros(sel.total)} sous={`dont ${euros(sel.communes)} en commun`} />
            <Kpi titre="Épargne" valeur={euros(sel.epargne)} sous={`+ ${euros(sel.versements)}/mois`} couleur="var(--vert)" />
          </div>
          <ul className="detail-mois">
            {sel.expenses.map((x) => <li key={x.id}><span>{x.label}</span><span className={'tag ' + x.owner}>{PROPRIOS[x.owner]}</span><b>{euros(x.amount)}</b></li>)}
          </ul>
        </div>
      )}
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
