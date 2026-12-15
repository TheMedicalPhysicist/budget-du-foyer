# Budget du foyer

Appli de budget partagée entre Flo et Laura : dépenses communes au prorata des salaires, épargne et placements, objectif maison, projets à long terme et historique mensuel. Fonctionne sur ordinateur et s'installe sur téléphone.

## Architecture

- Front : Vite + React (`src/`). Calculs purs dans `src/lib/calculs.js`, testés par `npm test`.
- Connexion : Firebase Authentication avec Google.
- Données : Firestore, document `foyer/principal` (une ligne = une entrée d'un dictionnaire, pour que deux personnes puissent modifier des lignes différentes en même temps) et `foyer/principal/mois/AAAA-MM` pour l'historique. Synchronisation en direct et cache hors ligne.
- Sécurité : `firestore.rules`, à coller dans la console Firebase avec les deux adresses Gmail du foyer. Aucun chiffre du foyer n'est dans ce code : les données sont importées depuis un fichier au premier lancement.

## Configuration

1. Renseigner `src/config.js` avec la configuration web du projet Firebase.
2. Coller `firestore.rules` (avec les deux adresses) dans Firestore > Règles > Publier.
3. Ajouter le domaine de l'appli dans Authentication > Paramètres > Domaines autorisés.
4. `npm run build`, puis publier le dossier `dist`.
