// Cosa finish:check deve provare, letto dal confronto con main.
// Un confronto che non riesce allarga sempre le prove, mai le stringe.

import { gitIn } from './git-main.mjs';

/** I file cambiati dal ramo contro `base`, da cui si scelgono gli spec. */
export function cambiatiPerLaScelta({ base, root }) {
  return gitIn(root)(['diff', '--name-only', `${base}...HEAD`]).out.split('\n').filter(Boolean);
}

/**
 * Il punto di `base` da cui parte `sha`, se il suo contenuto è identico: il ramo non porta niente. È la regola sola, per
 * l'avviso di ramo vuoto (dispatch) e per il salto delle prove. '' se cambia qualcosa o se il confronto non è certo: git
 * che non risponde, più di un punto di partenza. Si confrontano gli alberi, che nessuna configurazione di diff tocca.
 */
export function puntoSenzaModifiche({ base, sha, git }) {
  const punti = git(['merge-base', '--all', base, sha]);
  if (!punti.ok || !/^[0-9a-f]{40}$/.test(punti.out)) return '';
  const albero = (c) => { const r = git(['rev-parse', '--verify', '--quiet', `${c}^{tree}`]); return r.ok ? r.out : ''; };
  const ramo = albero(sha);
  return ramo && ramo === albero(punti.out) ? punti.out : '';
}

/**
 * Lo stesso punto, per chi salta le prove: un lavoro tutto nel server non ha niente che le prove dell'app possano dire
 * (#3920). Vuole anche main appena scaricato, sennò ''.
 */
export function mainUgualeAlRamo({ base, sha, fetchOk, remoteRefOk, git }) {
  return fetchOk && remoteRefOk ? puntoSenzaModifiche({ base, sha, git }) : '';
}

/** La riga con cui finish:check dice cosa salta e perché. PURA. */
export function testoRamoUgualeAMain(punto) {
  return `▸ Il ramo dell'app non cambia niente rispetto a main (${String(punto).slice(0, 8)}, il punto da cui parte): salto unit, prove importanti e spec dell'app, che proverebbero main. Se il lavoro sta nel server, le sue prove restano da fare.`;
}
