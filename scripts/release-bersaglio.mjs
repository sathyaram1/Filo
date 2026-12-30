// release-bersaglio.mjs — a quale versione si attaccano i file per Mac o Linux, e quale commit si costruisce per farlo (#3779).
// Accetta solo un tag vX.Y.Z passato da main, con la release pubblicata: altro codice girerebbe accanto ai segreti del rilascio.
// Gira dal primo checkout, con storia e tag, prima di npm ci. Prove: tests/unit/releaseBersaglio.test.mjs.

import { execFileSync } from './lib/lanci-nascosti.cjs';
import { appendFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { REPO, VERSIONE } from './release-pagina.mjs';
import { SCARICABILI } from './release-impronte.mjs';

const require = createRequire(import.meta.url);
require('../src/shared/firestoreValori.js');
const { firebaseApiKey, firebaseProjectId } = require('../src/main/auth/config.js');
const FV = globalThis.SN_FIRESTORE_VALORI;

const COMMIT =/^[0-9a-f]{40}$/;
const dormi = (ms) => new Promise((r) => setTimeout(r, ms));

/** Il numero scritto a mano, senza spazi e con la «v»: uno spazio incollato non deve costare un giro a vuoto. PURA. */
export function numeroScritto(testo) {
  const n = String(testo ?? '').replace(/\s/g, '');
  return n && !n.startsWith('v') ? `v${n}` : n;
}

function gitVero(argomenti) {
  return execFileSync('git', argomenti, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
}

/**
 * Il documento che l'app legge con src/main/ancoraRilascio.js. Caricare lei porterebbe accanto ai segreti del rilascio
 * mezza app, `constants.js` compreso, che un ramo qualunque cambia; che le due letture combacino lo tiene la prova.
 */
export async function registroVero(versione, richiesta = fetch) {
  try {
    const r = await richiesta(`${FV.base(firebaseProjectId)}/ancoreRilascio/${versione}?key=${firebaseApiKey}`, { signal: AbortSignal.timeout(15_000) });
    if (r.status === 404) return { letta: true, impronte: null };
    return r.ok ? { letta: true, impronte: FV.fsDocToObject(await r.json()).file } : { letta: false };
  } catch { return { letta: false }; }
}

/** Una release appena pubblicata GitHub può mostrarla in ritardo: si richiede. Le bozze qui rispondono 404. */
async function pubblicata({ repo, versione, token, api, fetchImpl, attese }) {
  let motivo = '';
  for (let i = 0; i <= attese.length; i += 1) {
    if (i) await dormi(attese[i - 1]);
    try {
      const r = await fetchImpl(`${api}/repos/${repo}/releases/tags/${versione}`, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'filo-release', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      if (r.ok && (await r.json()).draft === false) return '';
      motivo = r.status === 404 || r.ok ? `la release ${versione} non è pubblicata` : `GitHub non dice se la release ${versione} è pubblicata (HTTP ${r.status})`;
    } catch (e) {
      motivo = `GitHub non dice se la release ${versione} è pubblicata (${e?.message || e})`;
    }
  }
  return motivo;
}

/**
 * Lancia un Error col motivo, o scrive `versione` e `codice` con `scrivi`. La versione esce appena è in forma: se un
 * controllo dopo si ferma, l'avviso la nomina.
 */
export async function scegli({
  env, scrivi, git = gitVero, fetchImpl = fetch, registro = registroVero, attese = [10_000, 20_000, 30_000],
}) {
  const aMano = env.A_MANO === 'true';
  const versione = aMano ? numeroScritto(env.VERSIONE_A_MANO) : String(env.VERSIONE_APPENA_USCITA || '');
  if (aMano && !versione) throw new Error('avvio a mano senza il numero della versione: scrivilo nella casella (per esempio v0.2.229)');
  if (!VERSIONE.test(versione)) throw new Error(`«${versione.slice(0, 80)}» non è il numero di una versione: serve vX.Y.Z, per esempio v0.2.229`);
  scrivi('versione', versione);

  const file = SCARICABILI[env.PIATTAFORMA];
  if (!file) throw new Error(`piattaforma sconosciuta: ${env.PIATTAFORMA}`);
  if (!REPO.test(env.GITHUB_REPOSITORY || '')) throw new Error('GITHUB_REPOSITORY manca o è fuori forma');

  // Un ramo può chiamarsi come una versione: si chiede il tag per intero. Sull'altra strada il commit arriva da Windows.
  const chiesto = aMano ? `refs/tags/${versione}` : String(env.COMMIT_APPENA_USCITO || '');
  if (!aMano && !COMMIT.test(chiesto)) throw new Error(`manca il commit costruito per ${versione}`);
  let codice = '';
  try { codice = git(['rev-parse', '--verify', '--quiet', `${chiesto}^{commit}`]); } catch { /* resta vuoto */ }
  if (!COMMIT.test(codice)) throw new Error(aMano ? `il tag ${versione} non esiste` : `il commit ${chiesto} qui non c'è`);
  try { git(['merge-base', '--is-ancestor', codice, 'refs/remotes/origin/main']); } catch {
    throw new Error(`il codice di ${versione} (${codice}) non sta nella storia di main: non lo costruisco`);
  }

  const fuori = await pubblicata({
    repo: env.GITHUB_REPOSITORY, versione, token: env.GH_TOKEN, api: env.GITHUB_API_URL || 'https://api.github.com', fetchImpl, attese,
  });
  if (fuori) throw new Error(fuori);

  // Un pacchetto rifatto ha un'altra impronta: coprirebbe quello buono, e chi ha già Filo lo rifiuterebbe. Vale anche
  // per «Re-run failed jobs»; alla prima corsa di una versione nuova il registro non può averla.
  if (aMano || Number(env.GITHUB_RUN_ATTEMPT) > 1) {
    let r = null;
    for (let i = 0; i <= attese.length && !r?.letta; i += 1) {
      if (i) await dormi(attese[i - 1]);
      r = await registro(versione);
    }
    if (!r?.letta) throw new Error(`il registro delle impronte non risponde: senza, non so se i file per ${env.PIATTAFORMA} di ${versione} sono già a posto. Riprova più tardi`);
    const gia = file.filter((f) => r.impronte && r.impronte[f]);
    if (gia.length) throw new Error(`${gia.join(' e ')} di ${versione} hanno già l'impronta registrata: ricostruiti ne avrebbero un'altra e Filo non li installerebbe. Serve una versione nuova`);
  }

  scrivi('codice', codice);
  return { versione, codice };
}

const lanciato = () => {
  try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
};
if (process.argv[1] && lanciato()) {
  try {
    const { versione, codice } = await scegli({
      env: process.env, scrivi: (k, v) => appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`),
    });
    console.log(`Ci si attacca a ${versione}, costruendo ${codice}.`);
  } catch (e) {
    console.log(`::error::${String(e?.message || e).replace(/[\r\n]+/g, ' ')}.`);
    process.exitCode = 1;
  }
}
