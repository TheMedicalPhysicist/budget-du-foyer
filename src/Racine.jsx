import { useEffect, useState } from 'react';
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signInWithRedirect, getRedirectResult, signOut } from 'firebase/auth';
import { auth } from './firebase.js';
import App from './App.jsx';

export default function Racine() {
  const [user, setUser] = useState(undefined);
  const [err, setErr] = useState('');

  useEffect(() => {
    getRedirectResult(auth).catch((e) => setErr(messageErreur(e)));
    return onAuthStateChanged(auth, (u) => setUser(u));
  }, []);

  const connecter = async () => {
    setErr('');
    const p = new GoogleAuthProvider();
    p.setCustomParameters({ prompt: 'select_account' });
    try {
      await signInWithPopup(auth, p);
    } catch (e) {
      if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') {
        await signInWithRedirect(auth, p);
      } else if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') {
        setErr(messageErreur(e));
      }
    }
  };

  if (user === undefined) return <div className="chargement" role="status">Chargement…</div>;
  if (user) return <App user={user} onLogout={() => signOut(auth)} />;

  return (
    <main className="auth">
      <div className="auth-carte">
        <img src="./icone.svg" alt="" width="56" height="56" />
        <h1>Budget du foyer</h1>
        <p className="muet">Connectez-vous avec votre compte Google pour voir le budget partagé.</p>
        <button className="btn-google" onClick={connecter}>
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.9 6.2C12.4 13.6 17.7 9.5 24 9.5z" /><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z" /><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C1 16.5 0 20.1 0 24s1 7.5 2.6 10.8l7.9-6.2z" /><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-5 2.3-8.2 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.2C6.6 42.6 14.6 48 24 48z" /></svg>
          Se connecter avec Google
        </button>
        {err && <p className="erreur" role="alert">{err}</p>}
        <p className="muet petit">Seuls les deux comptes Google du foyer ont accès aux données.</p>
      </div>
    </main>
  );
}

function messageErreur(e) {
  if (e?.code === 'auth/unauthorized-domain') return "Ce site n'est pas encore autorisé dans Firebase (Authentication > Paramètres > Domaines autorisés).";
  if (e?.code === 'auth/network-request-failed') return 'Pas de connexion internet.';
  if (e?.code === 'auth/popup-blocked') return 'La fenêtre de connexion a été bloquée par le navigateur. Autorisez les fenêtres pop-up pour ce site, puis réessayez.';
  if (e?.code === 'auth/operation-not-allowed') return "La connexion Google n'est pas activée dans Firebase (Authentication > Méthode de connexion).";
  return `La connexion a échoué (${e?.code || e?.message || 'erreur inconnue'}). Réessayez.`;
}
