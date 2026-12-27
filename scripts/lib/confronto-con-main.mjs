// Cosa finish:check deve provare, letto dal confronto con main e, in un riallineamento, col commit verificato.
// Un confronto che non riesce allarga sempre le prove, mai le stringe.

import { gitIn } from './git-main.mjs';
import { fileRiscritti } from './su-main.mjs';

/**
 * Il commit da cui prendere ANCHE i file cambiati, in un giro di riallineamento: quello che
 * aveva passato la verifica, scritto da dispatch nel marcatore del ruolo. '' altrimenti. PURA.
 * Il ramo contro main non vede un file in conflitto risolto col lato di main.
 */
export function shaDelRiallineamento(marker) {
  const m = marker && typeof marker === 'object' ? marker : {};
  const sha = String(m.dal || '').trim();
  return m.role === 'verifier' && /^[0-9a-f]{7,40}$/i.test(sha) ? sha : '';
}

/**
 * I file da cui scegliere gli spec: il ramo contro `base`; in un giro di riallineamento SOLO quelli che il
 * riallineamento ha dovuto risolvere, con la stessa definizione della consegna (fileRiscritti). Il lavoro l'ha già
 * provato la verifica e il lato di main la sua suite: senza file risolti restano gli unit (#1907, #2237).
 */
export function cambiatiPerLaScelta({ base, marker, root }) {
  const g = gitIn(root);
  const righe = (r) => r.out.split('\n').filter(Boolean);
  const changed = righe(g(['diff', '--name-only', `${base}...HEAD`]));
  const dal = shaDelRiallineamento(marker);
  if (!dal) return { changed, nota: '' };
  const c = g(['cat-file', '-e', `${dal}^{commit}`]).ok || g(['fetch', 'origin', dal]).ok;
  const arrivati = c ? g(['diff', '--name-only', dal, 'HEAD']) : { ok: false };
  const risolti = arrivati.ok ? fileRiscritti(root, { prima: dal, base }) : { ok: false };
  if (!arrivati.ok || !risolti.ok) {
    const perche = arrivati.ok ? `non riesco a confrontarlo con questa punta (${risolti.errore})` : 'qui non c\'è';
    return { changed, nota: `Giro di riallineamento, ma il commit verificato ${dal.slice(0, 8)} ${perche}: scelgo gli spec solo dal ramo contro main, e i file del lavoro risolti col lato di main restano scoperti.` };
  }
  // Sulla stessa base del lavoro verificato nessuno ha portato main: un conflitto col main di adesso è arrivato dopo.
  const conflitti = risolti.basi.prima === risolti.basi.dopo ? [] : risolti.conflitti;
  const daRiprovare = [...new Set([...risolti.file, ...conflitti])].sort();
  const resto = righe(arrivati).filter((f) => !daRiprovare.includes(f)).length;
  const lavoro = changed.filter((f) => !daRiprovare.includes(f)).length;
  return {
    changed: daRiprovare,
    nota: `Giro di riallineamento: scelgo gli spec dai soli file che il riallineamento ha dovuto risolvere rispetto al lavoro verificato (${dal.slice(0, 8)}): ${daRiprovare.length}${daRiprovare.length ? '' : ', quindi corro solo gli unit'}. Il resto del lavoro (${lavoro} file) l'ha già provato la verifica, il resto del lato arrivato da main (${resto} file) la suite di main.`,
  };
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
