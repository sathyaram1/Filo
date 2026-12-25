// L'esito delle prove del server che finish:check lascia per la critica (#3970): la lettura, che dispatch importa a ogni
// giro e quindi resta leggera. Chi le corre e lo scrive è prove-del-server.mjs. Del server qui stanno solo sha e nomi di
// prove, nella cartella git, mai nel ramo. Regole: tests/unit/proveDelServer.test.mjs.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { gitIn } from './git-main.mjs';
import { marcatoreWorker } from './dati-worker.mjs';
import { ramoCorrente } from './lettura-diff.mjs';
import { cartellaDelServer, MAIN_SERVER, punteDelRamo } from './ramo-server.mjs';
import { dentroProveGiro } from './solo-tolte.mjs';

export const FILE_PROVE_SERVER = 'filo-prove-server.json';
const SHA = /^[0-9a-f]{40}$/;

// Non all'import: dispatch parte anche da una copia degli strumenti senza src/shared (come in dispatch-config).
const delGiroSulServer = (f) => {
  createRequire(import.meta.url)('../../src/shared/verifierRound.js');
  return globalThis.SN_VERIFIER_ROUND.dentroProveServer(f);
};

/** Il lavoro server di questo clone di worker: { clone, server, main }, o null se il lavoro sta tutto nell'app. */
export function lavoroServer(root, { cartella = cartellaDelServer, marcatore = marcatoreWorker } = {}) {
  if (!marcatore(root)) return null;
  const funzioni = cartella(root);
  if (!funzioni) return null;
  const clone = dirname(funzioni);
  const { sha, rev } = punteDelRamo(clone, ramoCorrente(root));
  const main = rev(MAIN_SERVER);
  if (!sha || !main || gitIn(clone)(['merge-base', '--is-ancestor', sha, main]).ok) return null;
  return { clone, server: sha, main };
}

export function fileProveServer(root, git = gitIn(root)) {
  const r = git(['rev-parse', '--git-path', FILE_PROVE_SERVER]);
  return r.ok && r.out ? resolve(root, r.out) : '';
}

export function leggiRegistro(root) {
  try { return JSON.parse(readFileSync(fileProveServer(root), 'utf8')); } catch (_) { return null; }
}

/** Il commit `ora` vale quanto `allora` se da lì cambiano solo prove del giro. */
function stessoCodice(cartella, allora, ora, delGiro) {
  if (!SHA.test(String(allora || '')) || !SHA.test(String(ora || ''))) return false;
  if (allora === ora) return true;
  const git = gitIn(cartella);
  if (!git(['merge-base', '--is-ancestor', allora, ora]).ok) return false;
  const d = git(['diff', '--name-only', allora, ora]);
  return d.ok && d.out.split('\n').filter(Boolean).every(delGiro);
}

/**
 * Cosa sa il registro delle prove del server per la critica che si registra su `app`: null se non è un lavoro server,
 * { manca } se per questi commit non c'è un esito, { nonRiuscita } col motivo, { campo } col campo `proveServer` del
 * verdetto (`null` se sono verdi).
 */
export function proveServerPerIlVerdetto(root, app, { lavoro = lavoroServer(root) } = {}) {
  if (!lavoro) return null;
  const r = leggiRegistro(root);
  const vale = r && !r.inCorso && stessoCodice(root, r.app, app, dentroProveGiro)
    && stessoCodice(lavoro.clone, r.server, lavoro.server, globalThis.SN_VERIFIER_ROUND.dentroProveServer);
  if (!vale) return { manca: true };
  if (r.nonRiuscita) return { nonRiuscita: String(r.nonRiuscita) };
  return { campo: r.rossi.length ? { server: r.server, main: r.main, rossi: r.rossi, rossiMain: r.rossiMain } : null };
}

/** Il rifiuto della critica senza l'esito delle prove del server. PURA. */
export const testoProveMancanti = (comando) => 'critica non registrata: è un lavoro server, e per i commit di adesso non c\'è '
  + 'l\'esito delle prove del server (non sono partite, corrono ancora o si sono fermate a metà). Il server riceverebbe la critica '
  + `come se fossero verdi. Corrile (uno o due minuti), poi registra la stessa critica:\n  node "${comando}"`;
