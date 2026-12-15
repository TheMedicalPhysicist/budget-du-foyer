// Thème clair / sombre : « auto » suit le réglage du téléphone ou de l'ordinateur.
const CLE = 'budget-theme';
const media = window.matchMedia('(prefers-color-scheme: dark)');

export const lireTheme = () => localStorage.getItem(CLE) || 'auto';

export function appliquerTheme(choix = lireTheme()) {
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
