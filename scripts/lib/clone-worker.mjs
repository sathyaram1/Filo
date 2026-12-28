// Un clone del repo per ogni worker in parallelo (SPEC-DOMANDE.md §12.2, #1157): cartelle di lavoro git che
// condividono la .git si contendono i lock di fetch e push. Non tocca mai il node_modules del principale (collegato,
// tolto prima della cartella). Unit test: tests/unit/cloneWorker.test.mjs. Comando: scripts/clone-worker.mjs.

import { spawnSync } from './lanci-nascosti.cjs';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, realpathSync, rmSync, rmdirSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { ensureSessionExcludes } from './branch-integrity.mjs';
import { preparaCopia } from './prepara-copia.mjs';
import { installaControlloSpedizione } from './copie-di-dati.mjs';
import { MARCATORE_WORKER } from './dati-worker.mjs';
import {
  MARCA_COLLEGATI, collegatoVoceAVoce, descrivi, fileBlocco, pacchettiDaInstallare, primoLivello, PERCORSO_ELECTRON, TETTO_INSTALLAZIONE_MS,
} from './pacchetti.mjs';
import { pinWorkerTools, pinnedDirWorker, TOOLS_ROOT } from './tools-pin.mjs';
import { applicaVersioneAlLock } from '../release-apply-version.mjs';

export { MARCATORE_WORKER, datiWorker, concorrenzaUnit } from './dati-worker.mjs';
export const REGISTRO = 'filo-cloni';

/** Dove nascono i clone: fuori dal progetto, per costruzione. `FILO_CLONI_DIR` per i test. */
export function baseCloni(env = process.env) {
  const scelta = String(env.FILO_CLONI_DIR || '').trim();
  return scelta ? resolve(scelta) : resolve(tmpdir(), 'filo-lavori');
}

export function indiceWorker(n) {
  const i = Number(n);
  if (!Number.isInteger(i) || i < 1 || i > 99) throw new Error(`indice del worker non valido: ${n} (da 1 a 99)`);
  return i;
}

/** Due URL di origin sono lo stesso remoto? Maiuscole, `.git` e barra finale non contano. PURA. */
export function stessoRemoto(a, b) {
  const n = (u) => String(u || '').trim().replace(/\\/g, '/').toLowerCase().replace(/\/+$/, '').replace(/\.git$/, '').replace(/\/+$/, '');
  return !!n(a) && n(a) === n(b);
}

// Le chiavi locali che servono a scaricare e spedire (in cloud stanno nella config del repo, non in quella globale).
const CHIAVE_ACCESSO = /^(credential\..*|http\..*|url\..*\.(insteadof|pushinsteadof)|core\.sshcommand)$/i;

/** Le voci `chiave\nvalore\0` di `git config --null --get-regexp`, solo quelle d'accesso. PURA. */
export function chiaviAccesso(uscitaNull) {
  return String(uscitaNull || '').split('\0').filter(Boolean).map((voce) => {
    const a = voce.indexOf('\n');
    return a < 0 ? [voce, ''] : [voce.slice(0, a), voce.slice(a + 1)];
  }).filter(([k]) => CHIAVE_ACCESSO.test(k));
}

function gitIn(cwd, args, { env } = {}) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', env: env || process.env, stdio: ['ignore', 'pipe', 'pipe'] });
  return { ok: r.status === 0, out: String(r.stdout || '').trim(), err: String(r.stderr || '').trim() };
}

/** Dove il principale tiene l'elenco dei suoi clone: dentro la sua .git, quindi mai in un commit. */
export function cartellaRegistro(principale) {
  const c = gitIn(principale, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  return c.ok && c.out ? resolve(c.out, REGISTRO) : '';
}

export function elencoCloni(principale) {
  const dir = cartellaRegistro(principale);
  if (!dir || !existsSync(dir)) return [];
  return readdirSync(dir).filter((n) => /^\d+$/.test(n)).map((n) => {
    let cartella = '';
    try { cartella = readFileSync(resolve(dir, n), 'utf8').split('\n')[0].trim(); } catch (_) { /* voce illeggibile */ }
    return { indice: Number(n), cartella, esiste: !!cartella && existsSync(cartella) };
  }).sort((a, b) => a.indice - b.indice);
}

const eLink = (p) => { try { return lstatSync(p).isSymbolicLink(); } catch (_) { return false; } };

/** Mai ricorsivo: si toglie il collegamento, non quello a cui punta (una junction attraversata svuota il principale). */
export function scollega(link) {
  if (!eLink(link)) return false;
  if (process.platform === 'win32') rmdirSync(link);
  else unlinkSync(link);
  return true;
}

function collega(verso, link) {
  symlinkSync(verso, link, process.platform === 'win32' ? 'junction' : 'dir');
}

// node_modules del clone è una cartella vera con un collegamento per ogni pacchetto del principale, non un collegamento
// solo: npm, svuotando o riordinando la cartella, toglie così i collegamenti invece dei pacchetti di tutti. Per lo
// stesso motivo gli ambiti (@x) sono cartelle con un collegamento per pacchetto, e .bin è una copia.
export { MARCA_COLLEGATI };

function copiaBin(da, a) {
  mkdirSync(a, { recursive: true });
  for (const voce of readdirSync(da, { withFileTypes: true })) {
    const s = resolve(da, voce.name);
    const d = resolve(a, voce.name);
    // Su Linux e Mac le voci sono collegamenti relativi (../pacchetto/cli.js): rifatti uguali portano al pacchetto
    // collegato del clone, e lì il tipo non conta. Su Windows sono file (cmd-shim) e si copiano.
    if (voce.isSymbolicLink() && process.platform !== 'win32') { try { collega(readlinkSync(s), d); continue; } catch (_) { /* sotto, copiato */ } }
    try { copyFileSync(s, d); } catch (_) { /* un collegamento rotto nel principale: niente da copiare */ }
  }
}

function collegaVoci(verso, nm, radice = true) {
  mkdirSync(nm, { recursive: true });
  for (const voce of readdirSync(verso, { withFileTypes: true })) {
    const da = resolve(verso, voce.name);
    const a = resolve(nm, voce.name);
    let cartella = voce.isDirectory();
    if (voce.isSymbolicLink()) { try { cartella = statSync(da).isDirectory(); } catch (_) { continue; } }
    if (!cartella) continue; // i file (.package-lock.json) npm li ricostruisce da sé
    if (radice && voce.name === '.bin') copiaBin(da, a);
    else if (radice && voce.name.startsWith('@')) collegaVoci(da, a, false);
    else collega(da, a);
  }
  if (radice) writeFileSync(resolve(nm, MARCA_COLLEGATI), `${verso}\n`, 'utf8');
}

/** I collegamenti di un node_modules collegato voce per voce: le voci e i pacchetti degli ambiti. */
function vociCollegate(nm) {
  if (!existsSync(nm) || eLink(nm)) return [];
  const voci = [];
  for (const nome of readdirSync(nm)) {
    const p = resolve(nm, nome);
    if (eLink(p)) voci.push(p);
    else if (nome.startsWith('@')) {
      try { for (const n of readdirSync(p)) if (eLink(resolve(p, n))) voci.push(resolve(p, n)); } catch (_) { /* non una cartella */ }
    }
  }
  return voci;
}

/** Toglie i collegamenti del node_modules di un clone, uno per uno; anche quello intero dei clone nati prima. */
export function scollegaPacchetti(nm) {
  if (scollega(nm) || !existsSync(nm)) return;
  for (const p of vociCollegate(nm)) scollega(p);
  rmSync(resolve(nm, MARCA_COLLEGATI), { force: true });
}

const restaUnCollegamento = (nm) => eLink(nm) || vociCollegate(nm).length > 0;

/** Il motivo di un'installazione fallita: le prime righe d'errore di npm, o l'ultima riga. PURA. */
export function motivoNpm(uscita) {
  const righe = String(uscita || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const errori = righe.filter((l) => /^npm (error|ERR!)\s+\S/.test(l) && !/complete log of this run/i.test(l));
  return (errori.length ? errori.slice(0, 3) : righe.slice(-1)).join(' / ').slice(0, 400);
}

function esegui(comando, args, cartella, env) {
  const r = spawnSync(comando, args, {
    cwd: cartella, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024,
    timeout: TETTO_INSTALLAZIONE_MS, shell: process.platform === 'win32' && comando === 'npm',
  });
  // Su stderr: stdout di chi lancia (dispatch, il comando dei clone) porta il suo JSON.
  process.stderr.write(`${r.stdout || ''}${r.stderr || ''}`);
  if (r.status === 0) return { ok: true, why: '' };
  if (r.error && r.error.code === 'ETIMEDOUT') return { ok: false, why: `fermato dopo ${TETTO_INSTALLAZIONE_MS / 60_000} minuti` };
  const motivo = motivoNpm(`${r.stderr || ''}\n${r.stdout || ''}`) || (r.error ? String(r.error.message || r.error) : '');
  return { ok: false, why: `uscito con ${r.status === null ? r.signal || 'errore' : r.status}${motivo ? `: ${motivo}` : ''}` };
}

// --prefer-offline: la cache di npm l'ha già riempita l'ambiente cloud coi pacchetti del lock di main (#2127). Lo stesso
// comando sta nel setup dei ruoli (routines/roles/_setup-ambiente.md): sentinella in tests/unit/setupAmbiente.test.mjs.
export const ARGOMENTI_NPM_CI = Object.freeze(['ci', '--prefer-offline', '--no-audit', '--no-fund']);
// Il package.json e il lock di un clone li ha scritti il ramo: gli script d'installazione che nomina non girano (#2302).
export const ARGOMENTI_NPM_CI_CLONE = Object.freeze([...ARGOMENTI_NPM_CI, '--ignore-scripts']);

function npmCiDavvero(cartella) {
  const ci = esegui('npm', [...ARGOMENTI_NPM_CI_CLONE], cartella, { ...process.env, ELECTRON_SKIP_BINARY_DOWNLOAD: '1' });
  if (!ci.ok) return { ok: false, why: `npm ci ${ci.why}` };
  const el = resolve(cartella, 'scripts', 'ensure-electron.mjs');
  if (!existsSync(el)) return { ok: true, why: '' };
  // Senza il binario di Electron i pacchetti servono lo stesso (smistamento, unit): lo dice, non ferma il worker.
  const r = esegui(process.execPath, [el], cartella, process.env);
  return r.ok ? { ok: true, why: '' } : { ok: true, why: '', electron: `ensure-electron ${r.why}` };
}

const leggi = (f) => { try { return readFileSync(f, 'utf8'); } catch (_) { return null; } };
// I fine riga e il numero del progetto non cambiano i pacchetti: né un checkout con autocrlf né un rilascio, che alza
// il numero anche nel lockfile (#2040), devono costare un'installazione.
const lock = (dir) => {
  const t = leggi(resolve(dir, 'package-lock.json'));
  if (t === null) return null;
  const lf = t.replace(/\r\n/g, '\n');
  const senzaNumero = applicaVersioneAlLock(lf, '0.0.0');
  return senzaNumero.ok ? senzaNumero.testo : lf;
};

// Un'installazione privata finita porta l'impronta del lock da cui è nata: rifarla costa minuti, e npm ci la cancella.
export const MARCA_PRIVATI = '.filo-privati';
const impronta = (testo) => createHash('sha1').update(String(testo ?? '')).digest('hex');
const privatiDi = (nm) => (eLink(nm) ? null : String(leggi(resolve(nm, MARCA_PRIVATI)) || '').trim() || null);
// npm scrive node_modules/.package-lock.json a installazione finita: senza, quelli del principale sono a metà.
const pacchettiPronti = (dir) => existsSync(resolve(dir, 'node_modules', '.package-lock.json'));

const dormi = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// Lo stesso file di chi avvia le prove (lib/pacchetti.mjs), che lo lascia vuoto: lì vale l'età. Qui c'è il pid, perché
// un dispatch fermato dal tempo del comando non lo toglie, e chi rilancia aspetterebbe un quarto d'ora per niente.
function bloccoVivo(f, ora) {
  let eta;
  try { eta = ora() - statSync(f).mtimeMs; } catch (_) { return false; }
  if (eta > TETTO_INSTALLAZIONE_MS) return false;
  const pid = Number.parseInt(String(leggi(f) || ''), 10);
  if (!(pid > 0)) return true;
  try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; }
}

function prendiBlocco(f, ora) {
  for (let i = 0; i < 2; i += 1) {
    // Una cartella dei blocchi che non si scrive non ferma l'installazione: resta solo senza blocco.
    try { writeFileSync(f, `${process.pid}\n`, { flag: 'wx' }); return true; } catch (e) { if (!e || e.code !== 'EEXIST') return true; }
    if (bloccoVivo(f, ora)) return false;
    rmSync(f, { force: true });
  }
  return false;
}

function installaPrivati(clone, nm, firma, { npmCi, avvisa, perche, blocchi, ora, attendi }) {
  const f = fileBlocco(clone, blocchi);
  if (!prendiBlocco(f, ora)) {
    avvisa('Un\'altra installazione dei pacchetti è in corso in questo clone: aspetto che finisca, non ne apro un\'altra.', { attesa: true });
    for (const fine = ora() + TETTO_INSTALLAZIONE_MS; bloccoVivo(f, ora) && ora() < fine;) attendi(1000);
    if (privatiDi(nm) === firma) return { ok: true, pacchetti: 'privati', why: '' };
    if (!prendiBlocco(f, ora)) return { ok: false, pacchetti: '', gruppo: 'npm', why: `l'altra installazione nel clone non ha finito in ${TETTO_INSTALLAZIONE_MS / 60_000} minuti` };
  }
  try {
    avvisa(`${perche}: installo i pacchetti nel clone con npm ci, ci vogliono alcuni minuti.`, { attesa: true });
    const daCollegati = eLink(nm) || collegatoVoceAVoce(nm);
    scollegaPacchetti(nm);
    if (restaUnCollegamento(nm)) return { ok: false, pacchetti: '', why: 'un collegamento a node_modules non si toglie: mi fermo' };
    if (daCollegati) rmSync(nm, { recursive: true, force: true });
    const r = npmCi(clone) || {};
    if (!r.ok) return { ok: false, pacchetti: '', gruppo: 'npm', why: r.why || 'npm ci non riuscito' };
    mkdirSync(nm, { recursive: true });
    writeFileSync(resolve(nm, MARCA_PRIVATI), `${firma}\n`, 'utf8');
    if (r.electron) avvisa(`Pacchetti installati, ma il binario di Electron non è arrivato (${r.electron}): le prove che aprono Filo non partono.`);
    return { ok: true, pacchetti: 'privati', why: '', ...(r.electron ? { electron: r.electron } : {}) };
  } finally {
    rmSync(f, { force: true });
  }
}

const suStderr = (m) => process.stderr.write(`[clone-worker] ${m}\n`);

/**
 * `node_modules` del clone: collegato pacchetto per pacchetto a quello del principale se `package-lock.json` è lo
 * stesso e il principale ha installato le versioni che fissa; altrimenti un'installazione privata (la cache di npm resta
 * condivisa), anche quando il principale i pacchetti non li ha, o non ha finito di installarli. Dopo che il clone è sul ramo.
 * `installa` false: dove servirebbe l'installazione privata non la fa, e restituisce `daInstallare` col perché.
 */
export function allineaPacchetti(clone, principale, {
  npmCi = npmCiDavvero, soloCollegati = false, installa = true, avvisa = suStderr, blocchi = tmpdir(), ora = Date.now, attendi = dormi,
} = {}) {
  const nm = resolve(clone, 'node_modules');
  const lockClone = lock(clone);
  const stesso = lockClone !== null && lockClone === lock(principale);
  const firma = impronta(lockClone);
  const privati = privatiDi(nm);
  if (lockClone !== null && privati === firma) return { ok: true, pacchetti: 'privati', why: '' };
  const pronti = pacchettiPronti(principale);
  // Lo stesso lock non basta: il principale può averlo ricevuto senza reinstallare, e il clone erediterebbe le sue
  // versioni, Electron compreso (#1141.8). Una libreria di primo livello che manca e basta no: la aggiungono in pochi
  // secondi le prove del clone, e un npm ci qui costerebbe minuti a ogni giro.
  const daCambiare = stesso && pronti ? pacchettiDaInstallare(clone, { base: principale }) : [];
  const assenti = new Set(daCambiare.filter((v) => !v.trovata && primoLivello(v.percorso) === v.percorso).map((v) => v.percorso));
  // Con un altro lock si collega lo stesso, tranne un altro Electron: le prove del giro non partirebbero (#2237.5).
  const motore = !stesso && pronti ? pacchettiDaInstallare(clone, { base: principale }).filter((v) => v.percorso === PERCORSO_ELECTRON) : [];
  const diversi = [...daCambiare.filter((v) => !assenti.has(primoLivello(v.percorso))), ...motore];
  const uguali = stesso && !diversi.length;
  // soloCollegati: chi non può aspettare un npm ci (dispatch) collega anche con un altro lock, e dice. Installa solo
  // quando non c'è niente da collegare: un worker senza pacchetti è peggio di qualche minuto d'attesa (#1906). Né
  // collega col lock uguale e le versioni diverse: il worker partirebbe col motore vecchio, e nessun avviso lo direbbe.
  const collegabile = uguali || (soloCollegati && !diversi.length);
  if (collegabile && pronti) {
    // Ogni volta da capo: il principale può aver aggiunto o tolto pacchetti da allora.
    scollegaPacchetti(nm);
    if (restaUnCollegamento(nm)) return { ok: false, pacchetti: '', why: 'un collegamento a node_modules non si toglie: mi fermo' };
    rmSync(nm, { recursive: true, force: true }); // un'installazione privata rimasta da un ramo prima
    // Al bersaglio vero: il node_modules di un worktree è già un collegamento a quello del principale.
    collegaVoci(realpathSync(resolve(principale, 'node_modules')), nm);
    return { ok: true, pacchetti: 'collegati', why: '', ...(uguali ? {} : { lockDiverso: true }) };
  }
  if (soloCollegati && privati && !diversi.length) return { ok: true, pacchetti: 'privati', why: '', lockDiverso: true };
  let perche = 'Il principale non ha i pacchetti installati, o non ha finito di installarli';
  if (diversi.length) perche = `Il principale non ha installato le versioni che il package-lock fissa (${descrivi(diversi)})`;
  else if (pronti) perche = 'Il package-lock del clone non è quello del principale';
  if (!installa) return { ok: true, pacchetti: '', why: '', daInstallare: perche };
  return installaPrivati(clone, nm, firma, { npmCi, avvisa, perche, blocchi, ora, attendi });
}

/**
 * Prepara (o riprende) il clone del worker `n`: `git clone --reference-if-able <principale> --dissociate <origin>`,
 * controllo che `origin` sia quello del principale, chiavi d'accesso copiate senza stamparle, pacchetti, marcatore,
 * voce nel registro, strumenti per worker. `pushUrl` e `registra: false` (solo la misura di K) mandano i push su un
 * repo nudo locale e lasciano il registro ai worker veri.
 */
export function preparaClone(principale, n, {
  base = baseCloni(), dest = '', paralleli = 0, pushUrl = '', strumentiDa = TOOLS_ROOT, basePin, npmCi, registra = true, soloCollegati = false, installa = true, avvisa,
} = {}) {
  let i;
  try { i = indiceWorker(n); } catch (e) { return { ok: false, why: e.message }; }
  const radice = resolve(principale);
  const dir = resolve(dest || resolve(base, String(i)));
  const url = gitIn(radice, ['remote', 'get-url', 'origin']).out;
  if (!url) return { ok: false, why: 'il principale non ha un origin: non saprei dove spedire' };

  const accesso = chiaviAccesso(gitIn(radice, ['config', '--local', '--null', '--get-regexp', '.']).out);
  // Le chiavi passano a git dall'ambiente, mai dalla riga di comando (che si legge nell'elenco dei processi).
  const envAccesso = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_COUNT: String(accesso.length) };
  accesso.forEach(([k, v], j) => { envAccesso[`GIT_CONFIG_KEY_${j}`] = k; envAccesso[`GIT_CONFIG_VALUE_${j}`] = v; });

  if (existsSync(dir)) {
    const suo = existsSync(resolve(dir, MARCATORE_WORKER)) && stessoRemoto(gitIn(dir, ['remote', 'get-url', 'origin']).out, url);
    if (!suo) return { ok: false, why: `${dir} esiste e non è un clone di worker di questo progetto: non lo tocco` };
    const f = gitIn(dir, ['fetch', '--quiet', 'origin'], { env: envAccesso });
    if (!f.ok) return { ok: false, why: `fetch nel clone fallito: ${f.err.split('\n')[0]}` };
  } else {
    mkdirSync(dirname(dir), { recursive: true });
    // Da un principale poco profondo git rifiuta di prendere gli oggetti in prestito: lì si scarica tutto.
    const comune = gitIn(radice, ['rev-parse', '--path-format=absolute', '--git-common-dir']).out;
    const shallow = gitIn(radice, ['rev-parse', '--is-shallow-repository']).out === 'true';
    // Col prestito git legge anche l'indice dei commit del principale (commit-graph, lo scrive la sua manutenzione):
    // dopo il distacco l'apertura dei file fallisce con «unable to parse commit» (verifica #1157 giro 5).
    const prestito = comune && !shallow ? ['--reference-if-able', comune, '--dissociate'] : [];
    const senzaIndice = prestito.length ? ['-c', 'core.commitGraph=false'] : [];
    const c = gitIn(dirname(dir), [...senzaIndice, 'clone', '--quiet', ...prestito, url, dir], { env: envAccesso });
    if (!c.ok) {
      rmSync(dir, { recursive: true, force: true });
      return { ok: false, why: `git clone fallito: ${c.err.split('\n').filter((l) => !/^warning/i.test(l))[0] || ''}` };
    }
    for (const [k, v] of accesso) gitIn(dir, ['config', '--local', '--add', k, v]);
  }

  // Un origin sbagliato spedirebbe in silenzio da un'altra parte (per esempio nella cartella del principale).
  const originClone = gitIn(dir, ['remote', 'get-url', 'origin']).out;
  if (!stessoRemoto(originClone, url)) {
    return { ok: false, why: `l'origin del clone (${originClone || 'nessuno'}) non è quello del principale: non lo uso` };
  }
  if (pushUrl) gitIn(dir, ['remote', 'set-url', '--push', 'origin', pushUrl]);

  // Il marcatore prima dei pacchetti: un'installazione fallita lascia un clone che il giro dopo riprende.
  mkdirSync(resolve(dir, '.claude'), { recursive: true });
  writeFileSync(resolve(dir, MARCATORE_WORKER), `${JSON.stringify({ indice: i, paralleli: Number(paralleli) || 0, principale: radice })}\n`, 'utf8');
  ensureSessionExcludes(dir);
  try { installaControlloSpedizione(dir); } catch (_) { /* senza, restano i controlli delle singole strade */ }
  preparaCopia(dir);

  const pacchetti = allineaPacchetti(dir, radice, { ...(npmCi ? { npmCi } : {}), ...(avvisa ? { avvisa } : {}), soloCollegati, installa });
  if (!pacchetti.ok) return { ok: false, dir, why: pacchetti.why, ...(pacchetti.gruppo ? { gruppo: pacchetti.gruppo } : {}) };

  const registro = registra ? cartellaRegistro(radice) : '';
  if (registro) {
    mkdirSync(registro, { recursive: true });
    writeFileSync(resolve(registro, String(i)), `${dir}\n`, 'utf8');
  }

  const pin = pinWorkerTools(dir, i, { da: strumentiDa, ...(basePin ? { base: basePin } : {}) });
  if (!pin.ok) return { ok: false, dir, why: `strumenti del worker non copiati: ${pin.why}` };
  return { ok: true, dir, strumenti: pin.dir, pacchetti: pacchetti.pacchetti, why: '' };
}

const stessaCartella = (a, b) => {
  const n = (p) => (process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p));
  return !!a && !!b && n(a) === n(b);
};

/**
 * Toglie il clone del worker `n`: prima il collegamento a node_modules, poi la cartella, la voce e gli strumenti. La
 * voce del registro se ne va solo se è di quella cartella: un `dest` altrui non cancella il worker vero col suo numero.
 */
export function togliClone(principale, n, { base = baseCloni(), dest = '', basePin, registra = true } = {}) {
  let i;
  try { i = indiceWorker(n); } catch (e) { return { ok: false, why: e.message }; }
  const registro = registra ? cartellaRegistro(resolve(principale)) : '';
  const voce = registro ? resolve(registro, String(i)) : '';
  const daRegistro = voce ? String(leggi(voce) || '').split('\n')[0].trim() : '';
  const dir = resolve(dest || daRegistro || resolve(base, String(i)));
  if (existsSync(dir)) {
    if (!existsSync(resolve(dir, MARCATORE_WORKER))) return { ok: false, dir, why: `${dir} non ha il marcatore del worker: non lo tolgo` };
    scollegaPacchetti(resolve(dir, 'node_modules'));
    if (restaUnCollegamento(resolve(dir, 'node_modules'))) return { ok: false, dir, why: 'un collegamento a node_modules non si toglie: mi fermo prima della cartella' };
    rmSync(dir, { recursive: true, force: true });
  }
  if (voce && (!daRegistro || stessaCartella(daRegistro, dir))) rmSync(voce, { force: true });
  const strumenti = pinnedDirWorker(i, ...(basePin ? [basePin] : []));
  const marca = String(leggi(resolve(strumenti, '.filo-repo-root')) || '').trim();
  if (marca && resolve(marca) === dir) rmSync(strumenti, { recursive: true, force: true });
  return { ok: true, dir, why: '' };
}

