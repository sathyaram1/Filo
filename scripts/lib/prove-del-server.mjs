// Le prove del server di un lavoro server, corse da finish:check sui commit puliti dei due rami, e il registro dei rossi
// per la critica (#3970): il server manda al correttore quelli del ramo. Del server qui restano solo sha e nomi di prove,
// nella cartella git, mai nel ramo. Regole: tests/unit/proveDelServer.test.mjs.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { gitIn } from './git-main.mjs';
import { concorrenzaUnit, marcatoreWorker } from './dati-worker.mjs';
import { ramoCorrente } from './lettura-diff.mjs';
import { cartellaDelServer, MAIN_SERVER, punteDelRamo } from './ramo-server.mjs';
import { ambienteColNode, nodeDelProgetto } from './node-del-progetto.cjs';
import { apriCopia } from './prova-test-nuovi.mjs';
import { dentroProveGiro } from './solo-tolte.mjs';
import '../../src/shared/verifierRound.js';

export const FILE_PROVE_SERVER = 'filo-prove-server.json';
const SHA = /^[0-9a-f]{40}$/;
const MODULI = 'functions/node_modules';
// Una corsa intera sta sotto i due minuti; oltre questo tetto è ferma, e un'uscita a metà non dice chi è rosso.
const TETTO_CORSA_MS = 20 * 60 * 1000;
const FILE_DI_PROVA = /^functions\/test\/[^\s›]+\.test\.js$/;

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

function leggiRegistro(root) {
  try { return JSON.parse(readFileSync(fileProveServer(root), 'utf8')); } catch (_) { return null; }
}

const scriviRegistro = (root, reg) => writeFileSync(fileProveServer(root), `${JSON.stringify(reg)}\n`);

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

/** Il Node che il server dichiara in functions/package.json: in finish:check gira quello di Filo, un altro. */
function nodeDelServer(funzioni) {
  const chiesto = (/\d+/.exec(String((JSON.parse(readFileSync(join(funzioni, 'package.json'), 'utf8')).engines || {}).node || '')) || [''])[0];
  const n = nodeDelProgetto(funzioni, { chiesto });
  if (n.nota) console.error(n.nota);
  return n;
}

function lancia(comando, args, { cwd, env }) {
  const r = spawnSync(comando, args, { cwd, env, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TETTO_CORSA_MS, windowsHide: true, shell: process.platform === 'win32' });
  if (r.error) throw new Error(`${comando} ${args[0]}: ${r.error.code === 'ETIMEDOUT' ? `ferma oltre ${TETTO_CORSA_MS / 60000} minuti` : r.error.message}`);
  if (r.signal) throw new Error(`${comando} ${args[0]}: interrotto (${r.signal})`);
  return { verde: r.status === 0, uscita: String(r.stdout || ''), errori: String(r.stderr || '') };
}

/** `npm test` delle functions in `dir`, con Filo in `filo`; `file`: solo quelli, dalla radice del server. */
function corriNpm({ dir, filo, file = [], insieme = 0 }) {
  const cwd = join(dir, 'functions');
  const n = nodeDelServer(cwd);
  const env = { ...ambienteColNode(n.bin), FILO_PUBLIC_REPO: filo };
  // Ereditate, cambiano come node riporta le prove del figlio.
  delete env.NODE_TEST_CONTEXT;
  delete env.NODE_OPTIONS;
  return lancia('npm', ['test', '--', '--test-reporter=tap', ...(insieme ? [`--test-concurrency=${insieme}`] : []), ...file.map((f) => f.replace(/^functions\//, ''))], { cwd, env });
}

function installa(clone) {
  const cwd = join(clone, 'functions');
  const r = lancia('npm', ['ci', '--no-audit', '--no-fund'], { cwd, env: ambienteColNode(nodeDelServer(cwd).bin) });
  if (!r.verde) throw new Error(`npm ci del server non riuscito: ${r.errori.trim().split('\n').slice(-3).join(' ').slice(0, 300)}`);
}

/** Porta `main` nella copia, come farà il cancello; in conflitto la copia resta com'era. */
function unisciMain(dir, main) {
  const git = gitIn(dir);
  const senza = ['-c', 'user.name=prova', '-c', 'user.email=prova@localhost', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=.nessun-gancio'];
  if (!git([...senza, 'merge', '-q', '--no-edit', main]).ok) git([...senza, 'merge', '--abort']);
}

/**
 * I rossi delle prove del server portati dal ramo e quelli di main: { rossi, rossiMain, instabili }. La corsa intera è
 * sui rami come sono: un rosso che nasce solo dall'incontro con main lo tratta il cancello, col riallineamento. Un rosso
 * conta se si ripete da solo con main dentro: una prova di tempi, o già corretta su main, non manda al correttore.
 * Come si legge un nome lo dice il server, dalla copia di main: `leggi`.
 */
export function trovaRossi({ corri, leggi, copie, inMain }) {
  const nomi = (r, dove) => {
    if (r.verde) return [];
    const rossi = leggi()(r.uscita);
    if (!rossi.length) throw new Error(`prove del server rosse ${dove} senza un nome nell'uscita`);
    return rossi;
  };
  const primi = nomi(corri(copie.ramo()), 'sul ramo');
  if (!primi.length) return { rossi: [], rossiMain: [], instabili: [] };
  const file = [...new Set(primi.map((n) => n.split(' › ')[0]))];
  // Un rosso che non sta in un file di prova (un passo, un avvio) si ritrova solo con la corsa intera.
  const soli = file.every((f) => FILE_DI_PROVA.test(f)) ? file : [];
  const dopo = new Set(nomi(corri({ ...copie.fusione(), file: soli }), 'sulla fusione con main'));
  const rossi = primi.filter((n) => dopo.has(n));
  const instabili = primi.filter((n) => !dopo.has(n));
  const suMain = soli.filter(inMain);
  const rossiMain = rossi.length && (suMain.length || !soli.length) ? nomi(corri({ ...copie.main(), file: suMain }), 'su main') : [];
  return { rossi, rossiMain, instabili };
}

/** L'esito per chi lancia i controlli: { rosso, testo }. `nuovi`: i rossi che main non ha. PURA. */
export function esitoProveServer({ reg, nuovi = [], instabili = [], ripreso = false }) {
  if (reg.nonRiuscita) {
    return { rosso: false, testo: `▸ Prove del server non corse: ${reg.nonRiuscita}. Non dicono niente del ramo: le corre il cancello prima di fondere.` };
  }
  const riga = (n) => `    ${n}`;
  const coda = instabili.length ? `\n  Rossi una volta e non ripetuti, da soli e con main dentro (non contano):\n${instabili.map(riga).join('\n')}` : '';
  const come = ripreso ? ' (esito già salvato per questi commit)' : '';
  if (nuovi.length) {
    return { rosso: true, testo: `✗ Prove del server rosse per il ramo, su main del server passano${come}:\n${nuovi.map(riga).join('\n')}\n`
      + `  La critica le porta al server, che manda il lavoro al correttore. Chi risolve le fa tornare verdi prima di consegnare.${coda}` };
  }
  const testa = reg.rossi.length ? `rosse solo quelle che sono rosse anche su main, non sono del ramo (${reg.rossi.length})` : 'verdi';
  return { rosso: false, testo: `▸ Prove del server: ${testa}${come}.${coda}` };
}

/**
 * Corre le prove del server per `app` e ne scrive il registro. null se non è un lavoro server. Un guasto (dipendenze,
 * Node, uscita illeggibile) non è un rosso: resta scritto col motivo, e la critica parte lo stesso.
 */
export function provaDelServer({ root, app, dire = () => {}, lavoro = lavoroServer(root), corri = corriNpm } = {}) {
  if (!lavoro) return null;
  const { clone, server, main } = lavoro;
  const om = gitIn(root)(['rev-parse', '--verify', '--quiet', 'refs/remotes/origin/main^{commit}']);
  const mainApp = om.ok ? om.out : app;
  const chiave = { app, server, main, mainApp };
  const aperte = new Map();
  const copia = (nome, repo, sha, moduli, unisci = '') => {
    if (!aperte.has(nome)) {
      aperte.set(nome, apriCopia(repo, sha, { moduli }));
      if (unisci) unisciMain(aperte.get(nome).dir, unisci);
    }
    return aperte.get(nome).dir;
  };
  const delServer = (nome, sha, unisci) => copia(nome, clone, sha, [MODULI], unisci);
  const dellApp = (nome, sha, unisci) => copia(nome, root, sha, ['node_modules'], unisci);
  // La regola del cancello, dalla copia di main del server: qui non se ne scrive un'altra.
  const regola = () => {
    const dir = delServer('server-main', main);
    return createRequire(join(dir, 'functions', 'package.json'))('./src/routine/rossiEreditati.js');
  };
  const nuoviDi = (reg) => (reg.rossi.length ? regola().confrontaRossi(reg.rossi, reg.rossiMain).nuovi : [])
    .filter((n) => !globalThis.SN_VERIFIER_ROUND.dentroProveServer(n.split(' › ')[0]));
  try {
    const prima = leggiRegistro(root);
    if (prima && !prima.inCorso && !prima.nonRiuscita && Object.keys(chiave).every((k) => prima[k] === chiave[k])) {
      return esitoProveServer({ reg: prima, nuovi: nuoviDi(prima), ripreso: true });
    }
    scriviRegistro(root, { ...chiave, inCorso: true });
    if (!existsSync(join(clone, MODULI))) { dire('dipendenze del server (npm ci)'); installa(clone); }
    const insieme = concorrenzaUnit((marcatoreWorker(root) || {}).paralleli);
    const copie = {
      ramo: () => ({ dir: delServer('server-ramo', server), filo: dellApp('app-ramo', app) }),
      fusione: () => ({ dir: delServer('server-fusione', server, main), filo: dellApp('app-fusione', app, mainApp) }),
      main: () => ({ dir: delServer('server-main', main), filo: dellApp('app-main', mainApp) }),
    };
    dire(`npm test del server su ${server.slice(0, 8)}, con l'app a ${String(app).slice(0, 8)}`);
    const { instabili, ...esito } = trovaRossi({
      corri: (x) => corri({ ...x, insieme }), leggi: () => regola().rossiDalRegistro, copie, inMain: (f) => existsSync(join(delServer('server-main', main), f)),
    });
    const reg = { ...chiave, ...esito };
    const nuovi = nuoviDi(reg);
    scriviRegistro(root, reg);
    return esitoProveServer({ reg, nuovi, instabili });
  } catch (e) {
    const reg = { ...chiave, nonRiuscita: String((e && e.message) || e).split('\n')[0].slice(0, 400) };
    try { scriviRegistro(root, reg); } catch (_) { /* senza registro la critica chiede di correrle, col motivo già stampato */ }
    return esitoProveServer({ reg });
  } finally {
    for (const c of aperte.values()) c.chiudi();
  }
}
