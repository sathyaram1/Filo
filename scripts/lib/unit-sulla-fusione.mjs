// Gli unit test sul RISULTATO della fusione del ramo con main, prima della fusione (#929, #1207).
// Non fonde e non spinge niente: lavora in cartelle temporanee e le toglie senza mai attraversare il collegamento
// a node_modules. La usano scripts/unit-fusione-azione.mjs e scripts/finish-local.mjs; sentinella: tests/unit/unitSullaFusione.test.mjs.

import { spawnSync, execFileSync } from './lanci-nascosti.cjs';
import {
  closeSync, existsSync, lstatSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync,
  unlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path, { basename, dirname, join, resolve, win32 } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { sommaRiepiloghi, perLaRiga, SOLO, collectTestFiles } from '../run-unit-tests.mjs';
import { gitIn, refspecMain } from './git-main.mjs';
import { COMANDI_DI_ACTIONS, senzaComandiDiActions } from './comandi-di-actions.mjs';

// Lo stesso di SN_NOVITA_FUSIONE.FILE: lo controlla tests/unit/unitSullaFusione.test.mjs.
export const FILE_NOVITA = 'src/shared/patchNotes.js';
// Solo quando serve: chi importa la prova per altro (dispatch, il canale) non deve dipendere da src/shared.
const novitaFusione = () => {
  if (!globalThis.SN_NOVITA_FUSIONE) createRequire(import.meta.url)(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'shared', 'novitaFusione.js'));
  return globalThis.SN_NOVITA_FUSIONE;
};
const elenchiFusione = () => {
  if (!globalThis.SN_ELENCHI_FUSIONE) createRequire(import.meta.url)(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'shared', 'elenchiFusione.js'));
  return globalThis.SN_ELENCHI_FUSIONE;
};
// La prova vede i conflitti che vede il server: il driver degli elenchi della copia (driver-elenchi.mjs) qui non lavora.
const SENZA_DRIVER_ELENCHI = ['-c', 'merge.elenchi.driver=git merge-file --marker-size=%L %A %O %B'];

// Il reporter è quello di QUESTI strumenti, non dell'albero provato: se l'albero lo rompesse, ogni prova uscirebbe
// «rossa anche su main» e fonderebbe tutto.
const REPORTER = pathToFileURL(resolve(dirname(fileURLToPath(import.meta.url)), 'riepilogo-unit.mjs')).href;

/** Quante volte si rifà la prova quando il server risponde che main si è mosso. */
export const TENTATIVI = 3;
// La storia intera del repo da una rete lenta: due minuti non bastano.
export const TETTO_STORIA_MS = 15 * 60 * 1000;
export const ESITI = Object.freeze(['verde', 'main_contenuto', 'rosso_anche_su_main', 'rosso_sulla_fusione', 'conflitto']);
// Gli esiti di una prova fatta con cui il finish va avanti, sul PC e in cloud; il server fonde anche su `main_contenuto`,
// che dice «nessuna prova serviva» (unit-fusione-azione.mjs). L'unico posto della regola: #1737 giro 1.
export const ESITI_CHE_PROSEGUONO = Object.freeze(['verde', 'rosso_anche_su_main']);
export const unitProseguono = (p) => !!p && !p.errore && !p.saltata && ESITI_CHE_PROSEGUONO.includes(p.esito);
export const TETTO_ROSSI = 40;
const MAIN = 'main';
export { gitIn, refspecMain };
const IDENTITA = ['-c', 'user.name=filo-prova-fusione', '-c', 'user.email=prova-fusione@filo.invalid', '-c', 'commit.gpgsign=false'];

const primaRiga = (s) => String(s || '').split(/\r?\n/).find((r) => r.trim()) || '';
// Assoluto in tutte e due le forme, su ogni piattaforma (win32 copre anche «/…»): con l'isAbsolute del sistema, su
// Linux «C:\…» restava intero e la stessa chiave usciva diversa.
const assoluto = (p) => win32.isAbsolute(p);

/** Un test rosso in una riga che due cartelle diverse, anche di sistemi diversi, scrivono uguale. `p` come perLaRiga. PURA. */
export function chiaveTest(r, root, p = path) {
  let file = r && r.file ? perLaRiga(String(r.file), root, p) : '?';
  // Fuori dalla cartella (forma corta e lunga dello stesso percorso su Windows): conta il pezzo da tests/ in poi.
  if (assoluto(file)) {
    const barre = file.replace(/\\/g, '/');
    const i = barre.lastIndexOf('/tests/');
    if (i >= 0) file = barre.slice(i + 1);
  }
  return `${file} › ${String((r && r.nome) ?? '?')}`;
}

/** I test rossi dalle righe del reporter del riepilogo, senza doppioni. PURA. */
export function rossiDa(righe, root) {
  const { rossi } = sommaRiepiloghi([Array.isArray(righe) ? righe : []]);
  return [...new Set(rossi.map((r) => chiaveTest(r, root)))].sort();
}

/**
 * L'esito della prova. PURA. `fusione`/`main` sono { ok, rossi }; senza `main` e con la fusione rossa risponde
 * `{ serveMain: true }`. Rosso anche su main: si fonde lo stesso (un main rotto non deve fermare tutte le fusioni),
 * salvo che la fusione rompa test che su main passano.
 */
export function decidiEsito({ contenuto = false, conflitto = null, fusione = null, main = null } = {}) {
  if (contenuto) return { esito: 'main_contenuto' };
  if (conflitto) return { esito: 'conflitto', file: Array.isArray(conflitto) ? conflitto : [] };
  if (!fusione) return { serveFusione: true };
  if (fusione.ok) return { esito: 'verde' };
  if (!main) return { serveMain: true };
  const rossiFusione = Array.isArray(fusione.rossi) ? fusione.rossi : [];
  if (main.ok) return { esito: 'rosso_sulla_fusione', rossi: rossiFusione };
  const rossiMain = Array.isArray(main.rossi) ? main.rossi : [];
  const nuovi = rossiFusione.filter((r) => !rossiMain.includes(r));
  // Solo se entrambi i lati hanno registrato i loro rossi: un runner caduto non è un elenco da confrontare.
  if (rossiFusione.length && rossiMain.length && nuovi.length) {
    return { esito: 'rosso_sulla_fusione', rossi: nuovi, rossiMain: rossiMain.length };
  }
  return { esito: 'rosso_anche_su_main', rossiMain: rossiMain.length };
}

/**
 * Il campo `provaUnit` della richiesta di fusione. PURA. null = nessun campo: la prova non si poteva fare
 * (nessun origin) e il server lo registra come uno strumento vecchio.
 */
export function campoPerIlServer(prova) {
  const p = prova || {};
  if (p.saltata) return null;
  const storia = campoStoria(p.storia);
  if (p.errore) return { esito: 'non_provata', motivo: String(p.errore).slice(0, 300), ...storia };
  const out = { esito: p.esito, mainSha: String(p.mainSha || ''), ...storia };
  if (p.esito === 'rosso_sulla_fusione') {
    const rossi = Array.isArray(p.rossi) ? p.rossi : [];
    out.rossi = rossi.slice(0, TETTO_ROSSI).map((r) => String(r).slice(0, 300));
    if (rossi.length > TETTO_ROSSI) out.altriRossi = rossi.length - TETTO_ROSSI;
  }
  if (p.esito === 'conflitto' && Array.isArray(p.file)) out.file = p.file.slice(0, TETTO_ROSSI).map((f) => String(f).slice(0, 300));
  if (p.novita && (p.esito === 'verde' || p.esito === 'rosso_anche_su_main')) out.novita = { ...p.novita };
  return out;
}

// Più di TETTO_ROSSI, e sotto i 128 KB di una variabile d'ambiente su Linux: l'elenco passa al lavoro che unisce le parti.
export const TETTO_ROSSI_QUI = 100;

/**
 * Tutti i rossi della prova su questo sistema, anche quelli che main ha già: chi unisce le parti ci legge se il rosso di
 * un altro sistema qui è verde (#2684). `rossiQuiParziali`: l'elenco non basta a dirlo. PURA.
 */
export function campoRossiQui(prova) {
  const p = prova || {};
  if (!Array.isArray(p.rossiQui)) return {};
  const parziali = !p.rossiQui.length || p.rossiQui.length > TETTO_ROSSI_QUI;
  return { rossiQui: p.rossiQui.slice(0, TETTO_ROSSI_QUI).map((r) => String(r).slice(0, 300)), ...(parziali ? { rossiQuiParziali: true } : {}) };
}

/** Lo sha git del blob con questo testo: il server lo ricalcola sul registro che scrive su main e lo confronta. PURA. */
export function shaBlob(testo) {
  const b = Buffer.from(String(testo), 'utf8');
  return createHash('sha1').update(`blob ${b.length}\u0000`).update(b).digest('hex');
}

/**
 * Nell'albero `dir` appena fuso, o fermo sui file in conflitto `conflitto`: le righe di novità del ramo unite a quelle di
 * main con la regola che applica anche il server (#2543), e committate, quando lo decide SN_NOVITA_FUSIONE.decidiUnione
 * (la stessa della fila del server, #2959.1). → null (non si unisce) | { ok: true, novita } | { ok: false, motivo }
 */
export function uniscaNovitaNellAlbero({ git, dir, mainSha, punta, conflitto = false, nessunHook = '', oggi = new Date().toISOString().slice(0, 10) }) {
  // Interi, a capo finale compreso: sono i byte che legge il server.
  const blob = (ref, file = FILE_NOVITA) => {
    try { return String(execFileSync('git', ['cat-file', 'blob', `${ref}:${file}`], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 })); } catch (_) { return null; }
  };
  const inConflitto = Array.isArray(conflitto) ? conflitto.length > 0 : !!conflitto;
  const main = blob(mainSha);
  let manifesto = null;
  try { manifesto = JSON.parse(blob(mainSha, 'package.json')); } catch (_) { /* lo dice sotto, se serve */ }
  const percorso = join(dir, ...FILE_NOVITA.split('/'));
  const { decidiUnione, uniscaNovita } = novitaFusione();
  let fuso = null;
  if (!inConflitto) { try { fuso = readFileSync(percorso, 'utf8'); } catch (_) { /* senza registro resta git */ } }
  const uscita = String((manifesto && manifesto.version) || '');
  if (!decidiUnione({ conflitto, main, fuso, uscita }).unisci) return null;
  if (main === null) return { ok: false, motivo: 'non leggo il registro di main' };
  if (!manifesto || typeof manifesto !== 'object') return { ok: false, motivo: 'non leggo il package.json di main' };
  const b = git(['merge-base', mainSha, punta]);
  if (!b.ok) return { ok: false, motivo: `non trovo la base comune (${primaRiga(b.out)})` };
  const base = blob(b.out.trim());
  const ramo = blob(punta);
  if (base === null || ramo === null) return { ok: false, motivo: 'non leggo il registro della base o del ramo' };
  const r = uniscaNovita({ base, main, ramo, manifesto, oggi });
  if (!r.ok) return { ok: false, motivo: r.motivo };
  writeFileSync(percorso, r.src, 'utf8');
  const nessuno = nessunHook ? ['-c', `core.hooksPath=${nessunHook}`] : [];
  const add = git(['add', '--', FILE_NOVITA]);
  const c = add.ok ? git([...IDENTITA, ...nessuno, 'commit', '--quiet', '--no-verify', ...(inConflitto ? ['--no-edit'] : ['--amend', '--no-edit'])]) : add;
  if (!c.ok) return { ok: false, motivo: `non riesco a committare il registro unito (${primaRiga(c.out)})` };
  return { ok: true, novita: { sha: shaBlob(r.src), righe: r.aggiunte.length, data: oggi, conflitto: inConflitto } };
}

/**
 * Nell'albero `dir` fermo sui file in conflitto `conflitto`, se oltre al registro ci sono solo elenchi condivisi: ogni
 * elenco cambiato da main e dal ramo prende l'unione della regola (#3036), come fa il server su una fusione in conflitto.
 * Lascia i file nell'indice; il commit lo fa l'unione del registro.
 * → null (non tocca a lei) | { ok: true, elenchi: [{ file, unite }] } | { ok: false, motivo }
 */
export function uniscaElenchiNellAlbero({ git, dir, mainSha, punta, conflitto = [] }) {
  const E = elenchiFusione();
  const file = Array.isArray(conflitto) ? conflitto : [];
  if (!file.some((f) => E.FILE.includes(f)) || !file.every((f) => f === FILE_NOVITA || E.FILE.includes(f))) return null;
  const b = git(['merge-base', mainSha, punta]);
  if (!b.ok) return { ok: false, motivo: `non trovo la base comune (${primaRiga(b.out)})` };
  const blob = (ref, f) => {
    try { return String(execFileSync('git', ['cat-file', 'blob', `${ref}:${f}`], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 })); } catch (_) { return null; }
  };
  const elenchi = [];
  for (const f of E.FILE) {
    const lati = { file: f, base: blob(b.out.trim(), f), main: blob(mainSha, f), ramo: blob(punta, f) };
    if (!E.daUnire(lati)) continue;
    const u = E.uniscaElenco(lati);
    if (!u.ok) return { ok: false, motivo: u.motivo };
    writeFileSync(join(dir, ...f.split('/')), u.src, 'utf8');
    const add = git(['add', '--', f]);
    if (!add.ok) return { ok: false, motivo: `non riesco a segnare ${f} come unito (${primaRiga(add.out)})` };
    elenchi.push({ file: f, unite: u.unite });
  }
  return { ok: true, elenchi };
}

/** Quanto era profondo il clone, per il registro del server (#958). PURA. */
function campoStoria(s) {
  if (!s || typeof s !== 'object') return {};
  if (!s.superficiale) return { storia: { superficiale: false } };
  return { storia: { superficiale: true, approfondito: Math.max(0, Math.floor(Number(s.approfondito) || 0)), intera: s.intera === true } };
}

const UNIT_DIR_REL = 'tests/unit';
const sfuggi = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Gli unit che un ramo può rompere, per la prova veloce (su Windows al cancello, #2225): i file di test che il ramo
 * cambia e quelli che nominano un file che cambia (modulo, aiuto, documento letto da una sentinella). PURA.
 * `cambiati` e `tutti` relativi alla radice con le barre normali; `leggi(rel)` il testo di un test.
 */
export function unitToccati({ cambiati = [], tutti = [], leggi = () => '' } = {}) {
  const cambiatiSet = new Set(cambiati.map((f) => String(f).replace(/\\/g, '/')));
  const nomi = [...new Set([...cambiatiSet].filter((f) => !tutti.includes(f)).map((f) => f.split('/').pop()).filter(Boolean))];
  // Il nome intero e non un pezzo: `a.js` non deve scegliere ogni test che nomina `data.js`.
  const cerca = nomi.length ? new RegExp(`(?:^|[^\\w.-])(?:${nomi.map(sfuggi).join('|')})(?![\\w.-])`) : null;
  return tutti.filter((t) => cambiatiSet.has(t) || (cerca && cerca.test(String(leggi(t) || '')))).sort();
}

/** La riga che dice cosa la prova ha fatto del registro delle novità. PURA. */
export function testoNovita(n) {
  const quante = n.righe === 1 ? 'una riga del ramo' : `${n.righe} righe del ramo`;
  return n.conflitto
    ? `▸ Novità: il conflitto sul registro risolto tenendo le righe dei due lati (${quante} nel blocco in cima). La fusione vera farà lo stesso.`
    : `▸ Novità: ${quante} sotto versioni già uscite su main ${n.righe === 1 ? 'portata' : 'portate'} nel blocco in cima. La fusione vera farà lo stesso.`;
}

/** La riga che dice cosa la prova ha fatto degli elenchi condivisi (#3036). PURA. */
export function testoElenchi(elenchi) {
  const quali = (elenchi || []).map((e) => e.file);
  if (!quali.length) return '▸ Elenchi: il conflitto si scioglie col registro, nessun elenco da unire.';
  return `▸ Elenchi: il conflitto su ${quali.join(', ')} risolto tenendo le aggiunte dei due lati. La fusione vera farà lo stesso.`;
}

/** Cosa si stampa dopo la prova. PURA. */
export function testoProva(prova) {
  const p = prova || {};
  const m = String(p.mainSha || '').slice(0, 8);
  const quali = Number.isInteger(p.toccati) ? `toccati dal ramo (${p.toccati} file) ` : '';
  const dove = p.contenuto ? `sul ramo, che contiene già main ${m}` : `sulla fusione con main ${m}`;
  if (p.saltata) return `▸ Unit sulla fusione: non provati (${p.motivo}). Il server lo registra.`;
  if (p.errore) return `▸ Unit sulla fusione: prova non riuscita (${p.errore}).`;
  switch (p.esito) {
    case 'main_contenuto': return `▸ Unit sulla fusione: il ramo contiene già main (${m}), il risultato è il ramo stesso.`;
    case 'verde': {
      const ins = Array.isArray(p.instabili) ? p.instabili : [];
      if (p.toccati === 0) return `▸ Unit ${dove}: il ramo non tocca nessun file di unit né file che nominano, niente da provare.`;
      if (!ins.length) return `▸ Unit ${quali}${dove}: verdi.`;
      return [`▸ Unit ${quali}${dove}: verdi. Rossi al primo giro, verdi da soli e rifacendo la suite intera, quindi instabili e non ${p.contenuto ? 'del ramo' : 'della fusione'}:`,
        ...ins.map((r) => `    ~ ${r}`)].join('\n');
    }
    case 'conflitto': return `▸ Unit sulla fusione con main ${m}: non provati, la fusione va in conflitto${p.file && p.file.length ? ` su ${p.file.join(', ')}` : ''}.`;
    case 'rosso_anche_su_main':
      return `▸ Unit ${quali}${dove}: rossi, ma rossi anche su main da solo e senza test rotti in più. Non è colpa del ramo${p.contenuto ? '.' : ': si fonde.'}`;
    case 'rosso_sulla_fusione': {
      const rossi = Array.isArray(p.rossi) ? p.rossi : [];
      return [
        `✗ Unit ${quali}${dove}: rossi, e su main da solo ${p.rossiMain ? 'questi passano' : 'sono verdi'}.`,
        ...(rossi.length ? rossi.map((r) => `    ✖ ${r}`) : ['    (nessun test rosso registrato: la causa è nell\'uscita qui sotto)']),
        ...(p.coda ? [`  Ultime righe dell'uscita ${p.contenuto ? 'sul ramo' : 'sulla fusione'}:`, ...String(p.coda).split('\n').map((r) => `    ${r}`)] : []),
      ].join('\n');
    }
    default: return `▸ Unit sulla fusione: esito ${p.esito}.`;
  }
}

/**
 * Toglie il collegamento a node_modules senza attraversarlo. Su Windows `rmdir` senza /s: su una junction toglie
 * la junction, su una cartella vera piena fallisce, che è il lato sicuro. Mai una rimozione ricorsiva qui.
 */
export function togliCollegamento(p) {
  let st;
  try { st = lstatSync(p); } catch (e) {
    return e && e.code === 'ENOENT' ? { ok: true } : { ok: false, motivo: `non riesco a leggere ${p}: ${e.message}` };
  }
  if (process.platform === 'win32') {
    spawnSync('cmd', ['/d', '/c', 'rmdir', p], { stdio: 'ignore', windowsHide: true });
  } else if (st.isSymbolicLink()) {
    try { unlinkSync(p); } catch (_) { /* lo dice il controllo sotto */ }
  } else {
    return { ok: false, motivo: `${p} non è un collegamento: non lo tocco` };
  }
  try { lstatSync(p); } catch (_) { return { ok: true }; }
  return { ok: false, motivo: `non riesco a togliere il collegamento ${p}` };
}

/** Toglie un worktree di prova, solo dopo avergli tolto il collegamento: i resti delle versioni di prima lo avevano dentro, e il lucchetto. */
export function chiudiAlbero(git, dir) {
  const c = togliCollegamento(join(dir, 'node_modules'));
  if (!c.ok) return c;
  git(['worktree', 'unlock', dir]);
  if (!git(['worktree', 'remove', '--force', dir]).ok) {
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (_) { /* resta: lo dice il controllo sotto */ }
    git(['worktree', 'prune']);
  }
  return existsSync(dir) ? { ok: false, motivo: `non riesco a togliere ${dir}` } : { ok: true };
}

/** node_modules vero del repo (nel worktree è già un collegamento: si segue fino in fondo). '' se non c'è. */
function cartellaModuli(root) {
  try { return realpathSync(join(root, 'node_modules')); } catch (_) { return ''; }
}

// Il collegamento a node_modules sta nella cartella base, accanto ai worktree e non dentro: un worktree interrotto
// resta nell'elenco del repo, e il `worktree unlock` + `remove --force` che git suggerisce attraverserebbe un
// collegamento al suo interno svuotando node_modules (verifica #929 giro 2). Node lo trova risalendo le cartelle.
const NOME_BASE = /^filo-fusione-[A-Za-z0-9]{6}$/;
const FILE_PID = 'pid';
// Una cartella di prova senza pid (o illeggibile) si considera viva finché è più giovane di così.
const VIVA_SENZA_PID_MS = 3 * 60 * 60 * 1000;

function apriAlbero(git, base, nome, sha) {
  const dir = join(base, nome);
  const r = git(['worktree', 'add', '--detach', '--quiet', dir, sha]);
  if (!r.ok) return { errore: `non riesco a preparare la cartella di prova (${primaRiga(r.out)})` };
  return { dir };
}

// I nomi dei worktree che una prova apre nella sua base: `ramo` è quello dei controlli di finish (#1480).
const ALBERI = ['fusione', 'main', 'ramo'];

/**
 * Un worktree staccato su `sha`, con node_modules collegato nella base: chi prova lì non vede la cartella cambiare ramo
 * sotto i piedi (#1480, D-91). { dir, base, moduli, chiudi } | { errore }. `chiudi` è sincrona e si può chiamare due volte.
 */
export function apriProvaSulCommit({ root, sha, git = gitIn(root) } = {}) {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'filo-fusione-')));
  try { writeFileSync(join(base, FILE_PID), String(process.pid)); } catch (_) { /* senza pid la cartella vale viva per età */ }
  const moduli = cartellaModuli(root);
  if (moduli) {
    try { symlinkSync(moduli, join(base, 'node_modules'), 'junction'); } catch (e) {
      togliBase(base);
      return { errore: `non riesco a collegare node_modules nella cartella di prova (${e.message})` };
    }
  }
  const a = apriAlbero(git, base, 'ramo', sha);
  let chiusa = false;
  const chiudi = () => {
    if (chiusa) return { ok: true };
    chiusa = true;
    const rimasti = [...(a.dir ? [chiudiAlbero(git, a.dir)] : []), togliCollegamento(join(base, 'node_modules'))].filter((r) => !r.ok);
    if (rimasti.length) return rimasti[0];
    return togliBase(base);
  };
  if (a.errore) { chiudi(); return { errore: a.errore }; }
  return { dir: a.dir, base, moduli: moduli ? join(base, 'node_modules') : '', chiudi };
}

/** La cartella base di una prova, senza mai attraversare il collegamento: prima lui, poi il resto. */
function togliBase(base) {
  const c = togliCollegamento(join(base, 'node_modules'));
  if (!c.ok) return c;
  // I tentativi: su Windows un processo appena uscito tiene la cartella ancora per un poco (#1063).
  try { rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (_) { /* lo dice il controllo sotto */ }
  return existsSync(base) ? { ok: false, motivo: `non riesco a togliere ${base}` } : { ok: true };
}

function pidVivo(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return !!(e && e.code === 'EPERM'); }
}

/** La cartella di prova appartiene a una prova ancora in corso (qui o in un'altra sessione)? Nel dubbio sì. */
function provaViva(base, { vivo = pidVivo, oraMs = Date.now() } = {}) {
  let pid = NaN;
  try { pid = Number.parseInt(readFileSync(join(base, FILE_PID), 'utf8'), 10); } catch (_) { /* senza pid: decide l'età */ }
  // La propria è in uso: la cartella dei controlli di finish vive mentre la prova sulla fusione pulisce (#1480).
  if (Number.isInteger(pid) && pid > 0) return pid === process.pid || vivo(pid);
  try { return oraMs - statSync(base).mtimeMs < VIVA_SENZA_PID_MS; } catch (_) { return false; }
}

/**
 * Toglie i resti delle prove interrotte: worktree registrati nel repo e cartelle nella temporanea di sistema, solo
 * di prove non più vive, sempre togliendo prima il collegamento. Mai un throw. @returns {string[]} le cartelle tolte
 */
export function pulisciResti({ git, tmp = tmpdir(), vivo = pidVivo, oraMs = Date.now() } = {}) {
  const basi = new Map();
  const aggiungi = (grezza, dir) => {
    if (!NOME_BASE.test(basename(grezza))) return;
    // git scrive la forma lunga con le barre normali, la temporanea di Windows può essere quella corta: una chiave sola.
    let base;
    try { base = realpathSync.native(grezza); } catch (_) { base = resolve(grezza); }
    if (!basi.has(base)) basi.set(base, new Set());
    if (dir) basi.get(base).add(dir);
  };
  const l = git(['worktree', 'list', '--porcelain']);
  if (l.ok) {
    for (const r of l.out.split(/\r?\n/)) {
      if (!r.startsWith('worktree ')) continue;
      const dir = r.slice(9).trim();
      if (ALBERI.includes(basename(dir))) aggiungi(dirname(dir), dir);
    }
  }
  try {
    for (const n of readdirSync(tmp)) aggiungi(join(tmp, n), '');
  } catch (_) { /* temporanea illeggibile: restano i registrati */ }
  const tolte = [];
  for (const [base, dirs] of basi) {
    if (existsSync(base) && provaViva(base, { vivo, oraMs })) continue;
    for (const nome of ALBERI) dirs.add(join(base, nome));
    const chiusi = [...dirs].map((d) => (existsSync(d) ? chiudiAlbero(git, d) : (git(['worktree', 'unlock', d]), { ok: true })));
    // La base si toglie solo se nessun collegamento è rimasto dentro: rmSync non li segue, ma non si rischia.
    if (chiusi.every((c) => c.ok) && !ALBERI.some((n) => { try { lstatSync(join(base, n, 'node_modules')); return true; } catch (_) { return false; } })) {
      if (togliBase(base).ok) tolte.push(base);
    }
  }
  if (basi.size) git(['worktree', 'prune']);
  return tolte;
}

function coda(file, righe = 40) {
  try { return readFileSync(file, 'utf8').trimEnd().split(/\r?\n/).slice(-righe).join('\n'); } catch (_) { return ''; }
}

function leggiRighe(file) {
  try {
    return readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap((l) => {
      try { return [JSON.parse(l)]; } catch (_) { return []; }
    });
  } catch (_) { return []; }
}

/** Il file di un test rosso, dalla sua chiave. PURA. '' se non c'è. */
export function fileDellaChiave(chiave) {
  const f = String(chiave || '').split(' › ')[0];
  return f && f !== '?' && !assoluto(f) && !f.split('/').includes('..') ? f : '';
}

export { COMANDI_DI_ACTIONS };

/**
 * `npm run test:unit` dell'albero provato, con l'uscita su file; con `file`, solo quei file (la riprova dei rossi).
 * { ok, rossi, coda } | { errore }.
 */
export function lanciaUnit(dir, base, nome, { file = null } = {}) {
  const runner = join(dir, 'scripts', 'run-unit-tests.mjs');
  if (!existsSync(runner)) return { errore: 'nell\'albero provato manca scripts/run-unit-tests.mjs' };
  const dest = join(base, `${nome}.jsonl`);
  const log = join(base, `${nome}.log`);
  const fd = openSync(log, 'w');
  // Lanciata da dentro un `node --test`, questa variabile farebbe dei test provati dei figli suoi: niente rapporti.
  // I file dei comandi di Actions no: il codice provato scriverebbe l'esito della propria prova (#2225).
  const { NODE_TEST_CONTEXT: _figlio, ...env } = senzaComandiDiActions(process.env);
  // I file li sceglie la prova (tutti, o `file`): la regola del PC dell'owner non li riduce (unit-sul-pc.mjs).
  env.FILO_UNIT_LONTANE = '0';
  let r;
  try {
    const reporter = ['--test-reporter=spec', '--test-reporter-destination=stdout', `--test-reporter=${REPORTER}`, `--test-reporter-destination=${dest}`];
    // Nessun tempo d'orologio qui sopra: un file fermo lo chiude la guardia del lanciatore, anche nella riprova (#1063).
    const args = file ? [runner, ...reporter, SOLO, ...file] : [runner, ...reporter];
    r = spawnSync(process.execPath, args, { cwd: dir, env, stdio: ['ignore', fd, fd], windowsHide: true });
  } finally { closeSync(fd); }
  if (r.error) return { errore: `non riesco a lanciare gli unit (${r.error.message})` };
  if (r.status === null) return { errore: `unit interrotti (${r.signal || 'segnale'})` };
  return { ok: r.status === 0, rossi: rossiDa(leggiRighe(dest), dir), coda: coda(log) };
}

/**
 * La prova. { esito, mainSha, rossi?, rossiQui?, rossiMain?, file?, coda?, contenuto? } | { saltata, motivo } | { errore, mainSha? }.
 * `ancheContenuto`: con main già dentro il ramo si prova il ramo stesso invece di rispondere `main_contenuto`
 * (serve a giudicare un unit rosso sul ramo, #1009). `mainSha`: il main da provare lo sceglie chi chiede (l'azione del
 * server, #1207), non la punta di origin di adesso. `unit: 'toccati'`: solo i file di `unitToccati`, anche su main
 * (la prova veloce su Windows, #2225); `unitContenuto` lo stesso per il ramo con main già dentro. `lancia` è iniettabile
 * solo per i test.
 */
export function provaUnitSullaFusione({
  root, punta, git = gitIn(root), gitStoria = gitIn(root, TETTO_STORIA_MS), lancia = lanciaUnit, scrivi = (s) => console.log(s),
  ancheContenuto = false, mainSha: mainDato = '', unit = 'tutti', unitContenuto = unit,
} = {}) {
  const remoti = git(['remote']);
  if (!remoti.ok) return { errore: `git non risponde (${primaRiga(remoti.out)})` };
  // I resti delle prove interrotte si tolgono a ogni richiesta, anche quando la prova poi non serve.
  pulisciResti({ git });
  if (!remoti.out.split(/\s+/).includes('origin')) return { saltata: true, motivo: 'nessun origin da cui prendere main' };
  // Su un clone del solo ramo questo download porta già tutta la storia di main (#958): tetto della storia, e se
  // fallisce la misura del clone arriva lo stesso al registro.
  const tagliato = git(['rev-parse', '--is-shallow-repository']);
  const misura = tagliato.ok && tagliato.out.trim() === 'true' ? { storia: { superficiale: true, approfondito: 0, intera: false } } : {};
  const m = mainDato ? mainScelto({ git, gitStoria, mainSha: mainDato }) : mainDiOrigin({ git, gitStoria });
  if (m.errore) return { errore: m.errore, ...misura };
  const { mainSha } = m;
  if (!/^[0-9a-f]{40}$/i.test(String(punta || ''))) return { errore: 'punta del ramo non valida', mainSha };
  const storia = assicuraStoria({ git: gitStoria, mainSha, punta });
  if (storia.errore) return { errore: storia.errore, mainSha, storia: storia.storia };
  if (storia.storia.superficiale) scrivi(testoStoria(storia.storia));
  return { ...provaSullaStoria({ root, punta, git, lancia, scrivi, mainSha, ancheContenuto, unit, unitContenuto }), storia: storia.storia };
}

function mainDiOrigin({ git, gitStoria }) {
  const f = gitStoria(['fetch', '--quiet', 'origin', refspecMain()]);
  if (!f.ok) return { errore: `non riesco a scaricare main da origin (${primaRiga(f.out)})` };
  const m = git(['rev-parse', '--verify', `refs/remotes/origin/${MAIN}^{commit}`]);
  const mainSha = m.ok ? m.out.trim() : '';
  return /^[0-9a-f]{40}$/i.test(mainSha) ? { mainSha } : { errore: 'non riesco a leggere lo sha di main' };
}

/** Il main nominato da chi chiede: dev'essere un commit, e se qui non c'è si scarica per sha. */
function mainScelto({ git, gitStoria, mainSha }) {
  const sha = String(mainSha || '').toLowerCase();
  if (!/^[0-9a-f]{40}$/.test(sha)) return { errore: 'sha di main non valido' };
  if (git(['cat-file', '-e', `${sha}^{commit}`]).ok) return { mainSha: sha };
  const f = gitStoria(['fetch', '--quiet', 'origin', sha]);
  if (!f.ok || !git(['cat-file', '-e', `${sha}^{commit}`]).ok) {
    return { errore: `non riesco a scaricare main ${sha.slice(0, 12)} da origin (${primaRiga(f.out) || 'commit assente'})` };
  }
  return { mainSha: sha };
}

/** Quanta storia scaricare a ogni passo prima di prenderla tutta. */
export const PASSI_STORIA = Object.freeze([50, 200, 1000]);

/**
 * Su un clone poco profondo (le routine in cloud) ramo e main non hanno una base comune in locale e la fusione di
 * prova fallisce con «unrelated histories» (#958), e il diff del controllo di sicurezza esce vuoto (#740): si scarica
 * storia a passi finché la base compare, poi tutta. `storia` va al server, che la registra: è la misura della
 * profondità dei cloni veri.
 */
export function assicuraStoria({ git, mainSha, punta, passi = PASSI_STORIA, main = MAIN } = {}) {
  const superficiale = () => { const r = git(['rev-parse', '--is-shallow-repository']); return r.ok && r.out.trim() === 'true'; };
  if (!superficiale()) return { storia: { superficiale: false } };
  const base = () => git(['merge-base', mainSha, punta]).ok;
  const storia = { superficiale: true, approfondito: 0, intera: false };
  if (base()) return { storia };
  // --deepen sposta TUTTI i confini del clone, anche quello del ramo, che è il lato tagliato.
  const prendi = (extra) => git(['fetch', '--quiet', ...extra, 'origin', `+refs/heads/${main}:refs/remotes/origin/${main}`]);
  for (const n of passi) {
    const f = prendi([`--deepen=${n}`]);
    if (!f.ok) return { errore: `non riesco a scaricare la storia che manca (${primaRiga(f.out)})`, storia };
    storia.approfondito += n;
    // Un approfondimento arrivato alla radice ha scaricato la storia intera: la misura lo dice.
    if (!superficiale()) storia.intera = true;
    if (base()) return { storia };
    if (storia.intera) break;
  }
  if (!storia.intera) {
    const f = prendi(['--unshallow']);
    if (!f.ok) return { errore: `non riesco a scaricare la storia intera (${primaRiga(f.out)})`, storia };
    storia.intera = true;
    if (base()) return { storia };
  }
  return { errore: 'ramo e main non hanno una base comune nemmeno con la storia intera', storia };
}

/** La riga che dice quanta storia è servita. PURA. */
export function testoStoria(s) {
  if (!s || !s.superficiale) return '';
  if (s.intera) return '▸ Clone poco profondo: per trovare la base comune con main ho scaricato la storia intera.';
  if (s.approfondito) return `▸ Clone poco profondo: per trovare la base comune con main ho scaricato ${s.approfondito} commit di storia in più.`;
  return '▸ Clone poco profondo, ma la base comune con main c\'era già.';
}

/** I file di unit toccati dal ramo, nell'albero `dir` già fuso. { file } | { errore }. */
function sceltiDalRamo({ git, dir, mainSha, punta }) {
  const d = git(['-c', 'core.quotepath=false', 'diff', '--name-only', `${mainSha}...${punta}`]);
  if (!d.ok) return { errore: `non riesco a leggere i file toccati dal ramo (${primaRiga(d.out)})` };
  const tutti = collectTestFiles(join(dir, ...UNIT_DIR_REL.split('/'))).map((f) => path.relative(dir, f).split(path.sep).join('/'));
  const leggi = (f) => { try { return readFileSync(join(dir, f), 'utf8'); } catch (_) { return ''; } };
  return { file: unitToccati({ cambiati: d.out.split(/\r?\n/).filter(Boolean), tutti, leggi }) };
}

function provaSullaStoria({ root, punta, git, lancia, scrivi, mainSha, ancheContenuto = false, unit = 'tutti', unitContenuto = unit }) {
  // Con main già dentro, il risultato della fusione è il ramo stesso: si prova lui.
  const contenuto = git(['merge-base', '--is-ancestor', mainSha, punta]).ok;
  if (contenuto && !ancheContenuto) return { esito: 'main_contenuto', mainSha };
  const soloToccati = (contenuto ? unitContenuto : unit) === 'toccati';
  // La base del ramo va detta: chi riprova un rosso «su main da solo» partendo da lì vede main di prima (#1580.1).
  const comune = contenuto ? null : git(['merge-base', mainSha, punta]);
  const baseRamo = comune && comune.ok ? String(comune.out || '').trim() : '';
  const segno = contenuto ? { contenuto: true } : (/^[0-9a-f]{40}$/i.test(baseRamo) ? { baseRamo } : {});
  const sulla = contenuto ? 'sul ramo' : 'sulla fusione';

  const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'filo-fusione-')));
  try { writeFileSync(join(base, FILE_PID), String(process.pid)); } catch (_) { /* senza pid la cartella vale viva per età */ }
  const nessunHook = join(base, 'nessun-hook');
  mkdirSync(nessunHook);
  const moduli = cartellaModuli(root);
  const alberi = [];
  if (moduli) {
    try { symlinkSync(moduli, join(base, 'node_modules'), 'junction'); } catch (e) {
      const t = togliBase(base);
      if (!t.ok) console.error(`[unit sulla fusione] ${t.motivo}`);
      return { errore: `non riesco a collegare node_modules nella cartella di prova (${e.message})`, mainSha };
    }
  }
  try {
    const a = apriAlbero(git, base, 'fusione', contenuto ? punta : mainSha);
    if (a.dir) alberi.push(a.dir);
    if (a.errore) return { errore: a.errore, mainSha };
    let novita = null;
    if (!contenuto) {
      const ga = gitIn(a.dir);
      const fusa = ga([...IDENTITA, '-c', `core.hooksPath=${nessunHook}`, ...SENZA_DRIVER_ELENCHI, 'merge', '--no-ff', '--no-edit', '--quiet', punta]);
      let n = null;
      let soloElenchi = false;
      if (!fusa.ok) {
        const u = ga(['diff', '--name-only', '--diff-filter=U']);
        const file = u.ok ? u.out.split(/\r?\n/).filter(Boolean) : [];
        if (!file.length) return { errore: `fusione di prova non riuscita (${primaRiga(fusa.out)})`, mainSha };
        // Un conflitto sul registro e sugli elenchi condivisi si risolve tenendo le righe dei due lati, come farà il server.
        const el = uniscaElenchiNellAlbero({ git: ga, dir: a.dir, mainSha, punta, conflitto: file });
        if (el && !el.ok) {
          scrivi(`▸ Elenchi: il conflitto non si risolve a macchina (${el.motivo}).`);
          return { ...decidiEsito({ conflitto: file }), mainSha };
        }
        if (el) scrivi(testoElenchi(el.elenchi));
        const resto = el ? file.filter((f) => f === FILE_NOVITA) : file;
        soloElenchi = Boolean(el) && !resto.length;
        n =uniscaNovitaNellAlbero({ git: ga, dir: a.dir, mainSha, punta, conflitto: resto.length ? resto : true, nessunHook });
        if (!n || !n.ok) {
          if (n) scrivi(`▸ Novità: il conflitto sul registro non si risolve a macchina (${n.motivo}).`);
          return { ...decidiEsito({ conflitto: file }), mainSha };
        }
      } else {
        n = uniscaNovitaNellAlbero({ git: ga, dir: a.dir, mainSha, punta, nessunHook });
        if (n && !n.ok) scrivi(`▸ Novità: le righe del ramo sotto versioni uscite non si spostano a macchina (${n.motivo}).`);
      }
      if (n && n.ok) {
        novita = n.novita;
        if (novita.righe || !soloElenchi) scrivi(testoNovita(novita));
      }
    }
    let scelti = null;
    if (soloToccati) {
      const s = sceltiDalRamo({ git, dir: a.dir, mainSha, punta });
      if (s.errore) return { errore: s.errore, mainSha };
      scelti = s.file;
      if (!scelti.length) return { ...decidiEsito({ fusione: { ok: true, rossi: [] } }), mainSha, ...segno, toccati: 0, ...(novita ? { novita } : {}) };
      scrivi(`▸ Solo gli unit toccati dal ramo (${scelti.length} file): ${scelti.join(', ')}`);
    }
    const quali = scelti ? { file: scelti } : {};
    const toccati = scelti ? { toccati: scelti.length } : {};
    scrivi(contenuto
      ? `▸ Unit sul ramo, che contiene già main ${mainSha.slice(0, 8)} (l'uscita completa resta in una cartella temporanea)`
      : `▸ Unit sul risultato della fusione con main ${mainSha.slice(0, 8)} (l'uscita completa resta in una cartella temporanea)`);
    let fusione = lancia(a.dir, base, 'fusione', quali);
    if (fusione.errore) return { errore: fusione.errore, mainSha };
    // Un rosso si riprova prima di giudicarlo: i test a tempo cedono con la macchina carica, e un instabile non è
    // colpa della fusione. Si rilanciano solo i loro file, sullo stesso albero.
    let instabili = [];
    const daRiprovare = [...new Set((fusione.ok ? [] : fusione.rossi).map(fileDellaChiave).filter(Boolean))];
    if (daRiprovare.length) {
      scrivi(`▸ Unit rossi ${sulla} (${fusione.rossi.length}): riprovo i loro file da soli`);
      const ri = lancia(a.dir, base, 'riprova', { file: daRiprovare });
      let ancora = ri.errore || ri.ok ? [] : fusione.rossi.filter((k) => ri.rossi.includes(k));
      if (!ri.errore && (ri.ok || ancora.length)) {
        let forse = fusione.rossi.filter((k) => !ancora.includes(k));
        if (forse.length) {
          // Verde da solo non vuol dire instabile: due test che si pestano i piedi solo girando insieme passano sempre
          // da soli (verifica #929 giro 3). Instabile è solo ciò che torna verde rifacendo la suite intera.
          scrivi(`▸ Verdi da soli (${forse.length}): rifaccio la suite intera ${sulla} per distinguere un instabile da due test che si rompono solo insieme`);
          const di = lancia(a.dir, base, 'di-nuovo', quali);
          if (di.errore) return { errore: di.errore, mainSha };
          const ripetuti = !di.ok && !di.rossi.length ? forse : forse.filter((k) => di.rossi.includes(k));
          ancora = [...ancora, ...ripetuti];
          forse = forse.filter((k) => !ripetuti.includes(k));
        }
        instabili = forse;
        fusione = ancora.length ? { ...fusione, rossi: ancora } : { ...fusione, ok: true, rossi: [] };
      }
    }
    let d = decidiEsito({ fusione });
    if (d.serveMain) {
      scrivi(`▸ Unit rossi ${sulla} (${fusione.rossi.length}): li riprovo su main da solo`);
      const b = apriAlbero(git, base, 'main', mainSha);
      if (b.dir) alberi.push(b.dir);
      if (b.errore) return { errore: b.errore, mainSha };
      // Un test che il ramo aggiunge su main non c'è: i suoi rossi sono del ramo.
      const suMain = scelti ? scelti.filter((f) => existsSync(join(b.dir, f))) : null;
      const main = suMain && !suMain.length ? { ok: true, rossi: [] } : lancia(b.dir, base, 'main', suMain ? { file: suMain } : {});
      if (main.errore) return { errore: main.errore, mainSha };
      d = decidiEsito({ fusione, main });
    }
    return { ...d, mainSha, ...segno, ...toccati, ...(fusione.ok ? {} : { rossiQui: fusione.rossi }), ...(novita ? { novita } : {}), ...(instabili.length ? { instabili } : {}), ...(d.esito === 'rosso_sulla_fusione' ? { coda: fusione.coda } : {}) };
  } finally {
    const collegamento = togliCollegamento(join(base, 'node_modules'));
    const rimasti = [...alberi.map((dir) => chiudiAlbero(git, dir)), collegamento].filter((r) => !r.ok);
    if (rimasti.length) {
      for (const r of rimasti) console.error(`[unit sulla fusione] ${r.motivo}: cartella lasciata in ${base}. Togli prima il collegamento node_modules con \`cmd /c rmdir\` (o \`rm\` del solo collegamento), mai una rimozione ricorsiva.`);
    } else {
      const t = togliBase(base);
      if (!t.ok) console.error(`[unit sulla fusione] ${t.motivo}`);
    }
  }
}

/**
 * La prova fatta per giudicare gli unit rossi del ramo da solo, se vale anche per la richiesta di fusione: stessa
 * punta, ramo senza main dentro (lì la richiesta porta `main_contenuto`, che non costa una corsa), esito che fa
 * proseguire. Rifarla sullo stesso main era una corsa intera degli unit pagata due volte (#1009). PURA.
 */
export function provaDaRiusare({ fatta, punta } = {}) {
  const p = fatta && fatta.prova;
  if (!p || !punta || fatta.punta !== punta || p.contenuto) return null;
  return unitProseguono(p) ? p : null;
}

/**
 * Prova, chiede, e rifà la prova se il server risponde che main si è mosso, fino a `tentativi` volte.
 * `fermaSe(prova)` true = non si chiede niente (il finish locale si ferma da sé su un rosso o su una prova mancata).
 * `primaProva`: una prova già fatta su questa punta vale per il primo tentativo; se main si è mosso lo dice il server.
 * @returns {Promise<{ prova, reply?, fermo?, tentativi, esaurito? }>}
 */
export async function chiediConProva({ root, punta, chiedi, mainMosso, fermaSe = () => false, tentativi = TENTATIVI, prova = provaUnitSullaFusione, scrivi = (s) => console.log(s), primaProva = null } = {}) {
  let ultima = null;
  for (let i = 1; i <= tentativi; i++) {
    // `await`: la prova del PC dell'owner la fa GitHub, e arriva tardi (prova-remota.mjs).
    ultima = i === 1 && primaProva ? primaProva : await prova({ root, punta, scrivi });
    scrivi(testoProva(ultima));
    if (fermaSe(ultima)) return { prova: ultima, fermo: true, tentativi: i };
    const reply = await chiedi(campoPerIlServer(ultima));
    if (!mainMosso(reply)) return { prova: ultima, reply, tentativi: i };
    if (i === tentativi) return { prova: ultima, reply, tentativi: i, esaurito: true };
    scrivi(`▸ Il server dice che main si è mosso dopo la prova${reply && reply.mainSha ? ` (adesso è ${String(reply.mainSha).slice(0, 8)})` : ''}: la rifaccio (${i + 1} di ${tentativi}).`);
  }
  return { prova: ultima, tentativi, esaurito: true };
}
