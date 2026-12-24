// Thème clair / sombre : « auto » suit le réglage du téléphone ou de l'ordinateur.
const CLE = 'budget-theme';
const media = window.matchMedia('(prefers-color-scheme: dark)');

/** Thème de chacun : radiothérapie pour Flo, cabinet dentaire pour Laura. */
export const THEME_DE = { flo: 'radio', laura: 'dentiste' };
export const themeChoisi = () => localStorage.getItem(CLE) != null;

export const lireTheme = () => localStorage.getItem(CLE) || 'auto';

export function appliquerTheme(choix = lireTheme()) {
  document.documentElement.style.background = ''; // fond d'attente posé par index.html
  const perso = { radio: '#07111F', dentiste: '#FFF0F5', neon: '#12081F', chalet: '#0E1B33', aventure: '#DFF1FF' };
  if (perso[choix]) {
    document.documentElement.dataset.theme = choix;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', perso[choix]);
    return;
  }
  const sombre = choix === 'sombre' || (choix === 'auto' && media.matches);
  document.documentElement.dataset.theme = sombre ? 'sombre' : 'clair';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', sombre ? '#0F1117' : '#F4F5FA');
}

export function choisirTheme(choix) {
  localStorage.setItem(CLE, choix);
  appliquerTheme(choix);
}

media.addEventListener?.('change', () => appliquerTheme());
appliquerTheme();
