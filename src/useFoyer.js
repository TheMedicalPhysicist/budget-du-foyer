import { useCallback, useEffect, useState } from 'react';
import { doc, onSnapshot, updateDoc, setDoc, deleteField, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase.js';
import { versAppli, versStockage, reglagesGardes, nouvelId, cleRegle } from './lib/donnees.js';

export const refFoyer = () => doc(db, 'foyer', 'principal');

// Garde un nombre tant que la saisie est complète ("12", "1.5"), sinon le texte tapé ("", "1.").
const valeur = (v) => {
  if (typeof v !== 'string') return v;
  const t = v.trim().replace(',', '.');
  return t !== '' && /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : v;
};

export function useFoyer(user) {
  const [brut, setBrut] = useState(undefined); // undefined = chargement, null = pas encore créé
  const [meta, setMeta] = useState({ enAttente: false, horsCache: true });
  const [erreur, setErreur] = useState('');

  useEffect(() => onSnapshot(refFoyer(), { includeMetadataChanges: true }, (snap) => {
    setBrut(snap.exists() ? snap.data() : null);
    setMeta({ enAttente: snap.metadata.hasPendingWrites, horsCache: !snap.metadata.fromCache });
    setErreur('');
  }, (e) => {
    setErreur(e.code === 'permission-denied'
      ? "Ce compte Google n'a pas accès au budget du foyer."
      : 'Connexion aux données impossible pour le moment.');
    setBrut(null);
  }), []);

  const signer = { updatedBy: user?.email || '', updatedAt: serverTimestamp() };
  const ecrire = useCallback((champs) => {
    updateDoc(refFoyer(), { ...champs, ...signer }).catch((e) => setErreur("Modification refusée ou impossible : " + (e.code || e.message)));
  }, [user?.email]); // eslint-disable-line

  const actions = {
    reglage: (k, v) => ecrire({ [`settings.${k}`]: valeur(v) }),
    champ: (liste, id, k, v) => ecrire({ [`${liste}.${id}.${k}`]: valeur(v), ...(liste === 'savings' ? { exampleSavings: false } : {}) }),
    ajouter: (liste, ligne) => { const id = nouvelId(); ecrire({ [`${liste}.${id}`]: { ...ligne, order: Date.now() } }); return id; },
    supprimer: (liste, id) => ecrire({ [`${liste}.${id}`]: deleteField() }),
    restaurer: (liste, ligne) => { const { id, ...r } = ligne; ecrire({ [`${liste}.${id}`]: r }); },
    peaAjouter: (achats) => ecrire(Object.fromEntries(achats.map(({ cle, ...a }) => [`pea.achats.${cle}`, a]))),
    peaChamp: (cles, champ, v) => ecrire(Object.fromEntries(cles.map((k) => [`pea.achats.${k}.${champ}`, v === '' ? deleteField() : valeur(v)]))),
    peaSupprimer: (cles) => ecrire(Object.fromEntries(cles.map((k) => [`pea.achats.${k}`, deleteField()]))),
    notifAppareil: (h, v) => ecrire({ [`notifs.appareils.${h}`]: v ?? deleteField() }),
    vue: (uid, v) => ecrire({ [`vues.${uid}`]: v }),
    affichage: (uid, v) => ecrire({ [`affichage.${uid}`]: v }),
    theme: (uid, t) => ecrire({ [`themes.${uid}`]: t }),
    widgetCle: (cle) => ecrire({ 'widget.cle': cle ?? deleteField() }),
    profil: (uid, qui) => ecrire({ [`profils.${uid}`]: qui }),
    regle: (mot, cat) => ecrire({ [`regles.${cleRegle(mot)}`]: { mot, cat } }),
    oublierRegle: (mot) => ecrire({ [`regles.${cleRegle(mot)}`]: deleteField() }),
    // releves : { cle: ops[] } à écrire ; purger : clés à supprimer
    releves: (maj, purger = []) => ecrire({
      ...Object.fromEntries(Object.entries(maj).map(([k, ops]) => [`releves.${k}`, { ops }])),
      ...Object.fromEntries(purger.map((k) => [`releves.${k}`, deleteField()])),
    }),
    remplacerTout: (donnees) => setDoc(refFoyer(), { ...versStockage(donnees), ...reglagesGardes(brut), ...signer }),
  };

  return {
    data: brut ? versAppli(brut) : brut,
    auteur: brut ? { by: brut.updatedBy, at: brut.updatedAt?.toDate?.() } : null,
    meta, erreur, actions,
  };
}
