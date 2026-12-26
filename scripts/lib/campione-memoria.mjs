// Il campione della memoria mentre finish:check gira (#3048): dopo una ripartenza del contenitore i contatori ripartono
// da zero, e com'era prima lo dice solo un campione su disco. Lo scrive un processo a parte, accanto al segno della corsa,
// che muore con lei; non tocca altro. Regole: tests/unit/campioneMemoria.test.mjs.

import { spawn } from 'node:child_process';
import { readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chiave, leggiFile, letturaMemoria } from './memoria-contenitore.mjs';

export const FILE_CAMPIONE = 'filo-controlli-memoria.json';
export const FILE_IN_CORSO = 'filo-controlli-spec-in-corso.json';
// Abbastanza fitto da vedere una prova che sale verso il tetto; ogni passo legge una manciata di file di /proc.
export const OGNI_MS = 5000;
// Oltre questa quota del tetto la memoria è la causa probabile, e il guasto lo dice.
export const QUOTA_VICINA = 0.9;

/** Un file accanto al segno della corsa o alla memoria dei verdi: stanno tutti nella cartella git. PURA. */
export const accanto = (file, nome) => (file ? join(dirname(file), nome) : '');

export function leggiJson(file) {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch (_) { return null; }
}

/** Intero o niente: un contenitore che riparte a metà scrittura non lascia un campione illeggibile. */
export function scriviJson(file, dati) {
  const testo = `${JSON.stringify(dati)}\n`;
  const tmp = `${file}.${process.pid}.tmp`;
  try { writeFileSync(tmp, testo); renameSync(tmp, file); return true; } catch (_) {
    try { unlinkSync(tmp); } catch (_e) { /* mai nato */ }
    // Su Windows la rinomina fallisce se un lettore tiene aperto il file.
    try { writeFileSync(file, testo); return true; } catch (_e) { return false; }
  }
}

function elencoProc() {
  try { return readdirSync('/proc').filter((n) => /^\d+$/.test(n)); } catch (_) { return null; }
}

/**
 * La memoria di `pid` e dei suoi discendenti, in MB: la quota propria (Pss) di ciascuno, perché le pagine che i processi
 * di Electron condividono non si contino più volte; VmRSS dove Pss non si legge. NaN senza /proc.
 */
export function memoriaAlbero(pid, { leggi = leggiFile, elenca = elencoProc } = {}) {
  const voci = elenca();
  if (!voci) return NaN;
  const figli = new Map();
  for (const n of voci) {
    const stat = String(leggi(`/proc/${n}/stat`) || '');
    const ppid = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]);
    if (!Number.isInteger(ppid) || !stat) continue;
    if (!figli.has(ppid)) figli.set(ppid, []);
    figli.get(ppid).push(Number(n));
  }
  let kb = 0;
  let letti = 0;
  const visti = new Set();
  const coda = [Number(pid)];
  while (coda.length) {
    const p = coda.pop();
    if (visti.has(p)) continue;
    visti.add(p);
    const pss = chiave(leggi(`/proc/${p}/smaps_rollup`), 'Pss:');
    const k = Number.isFinite(pss) ? pss : chiave(leggi(`/proc/${p}/status`), 'VmRSS:');
    if (Number.isFinite(k)) { kb += k; letti += 1; }
    coda.push(...(figli.get(p) || []));
  }
  return letti ? Math.round(kb / 1024) : NaN;
}

const mb = (v) => (Number.isFinite(v) ? v : null);

/**
 * Il campione dopo una lettura: `ultimo` è l'ultima, `picco` quella con più memoria usata dai comandi, `piccoAlbero`
 * quella con più memoria di finish:check e dei suoi figli. Il campione di un'altra corsa (pid o partenza) riparte. PURA.
 */
export function aggiornaCampione(prec, {
  pid, inizio, ora, memoria = null, alberoMb = NaN, fase = '', spec = [], campionatore = 0, ogniMs = OGNI_MS,
} = {}) {
  const stessa = !!(prec && prec.pid === pid && prec.inizio === inizio);
  const m = memoria || {};
  const punto = {
    ora,
    usataMb: mb(m.usataMb),
    disponibileMb: mb(m.disponibileMb),
    // Senza un tetto dei comandi il riferimento è la RAM della macchina.
    tettoMb: mb(Number.isFinite(m.tettoMb) ? m.tettoMb : m.totaleMb),
    alberoMb: mb(alberoMb),
    // Dopo una ripartenza del contenitore i contatori sono da zero: le uccisioni di prima le dice solo l'ultimo campione (#4028).
    uccisioniSistema: mb(m.uccisioniSistema),
    uccisioniComandi: mb(m.uccisioniComandi),
    fase: String(fase || ''),
    spec: (Array.isArray(spec) ? spec : []).map(String),
  };
  const supera = (p, k) => punto[k] !== null && !(p && Number.isFinite(p[k]) && p[k] >= punto[k]);
  const picco = stessa ? prec.picco || null : null;
  const piccoAlbero = stessa ? prec.piccoAlbero || null : null;
  const kernel = [m.piccoMb, stessa ? prec.piccoComandiMb : NaN].filter(Number.isFinite);
  return {
    pid,
    inizio,
    ogniMs,
    campionatore: campionatore || (stessa ? prec.campionatore || 0 : 0),
    campioni: (stessa && Number.isInteger(prec.campioni) ? prec.campioni : 0) + 1,
    ultimo: punto,
    picco: supera(picco, 'usataMb') ? punto : picco,
    piccoAlbero: supera(piccoAlbero, 'alberoMb') ? punto : piccoAlbero,
    piccoComandiMb: kernel.length ? Math.max(...kernel) : null,
  };
}

/** Il campione della corsa del segno, o null: quello di un'altra corsa non dice niente di questa. */
export function campioneDellaCorsa(fileCorsa, segno) {
  const c = fileCorsa ? leggiJson(accanto(fileCorsa, FILE_CAMPIONE)) : null;
  return c && segno && c.pid === segno.pid && c.inizio === segno.inizio && c.ultimo ? c : null;
}

/**
 * Un passo: memoria dei comandi, memoria dei figli, fase e spec in corso, nel campione. Gli spec valgono solo se il
 * reporter li ha scritti nella fase di adesso: quelli di un lotto finito male non sono di questa. false senza la corsa.
 */
export function passoDelCampione(fileCorsa, {
  pid, memoria = letturaMemoria, albero = memoriaAlbero, ora = () => new Date().toISOString(), campionatore = 0, ogniMs = OGNI_MS,
} = {}) {
  const segno = leggiJson(fileCorsa);
  if (!segno || segno.pid !== pid) return false;
  const inCorso = leggiJson(accanto(fileCorsa, FILE_IN_CORSO));
  const fresco = !!(inCorso && Array.isArray(inCorso.spec) && Date.parse(inCorso.ora) >= Date.parse(segno.faseDa));
  const file = accanto(fileCorsa, FILE_CAMPIONE);
  const scritto = scriviJson(file, aggiornaCampione(leggiJson(file), {
    pid, inizio: segno.inizio, ora: ora(), memoria: memoria(), alberoMb: albero(pid), fase: segno.fase,
    spec: fresco ? inCorso.spec : [], campionatore, ogniMs,
  }));
  // La corsa può finire durante la lettura della memoria e togliere il campione prima di questa scrittura: senza
  // riguardare il segno il file rinato resterebbe per sempre (#3527). L'uscita toglie il segno per primo.
  if (campioneDellaCorsa(fileCorsa, leggiJson(fileCorsa))) return scritto;
  if (campioneDellaCorsa(fileCorsa, segno)) { try { unlinkSync(file); } catch (_) { /* già tolto */ } }
  return false;
}

const QUI = fileURLToPath(import.meta.url);

/** Il campionatore della corsa `pid`, figlio suo. Nasce fuori dal clone: non tiene fermi «aspetta» e il rilascio. */
export function avviaCampionatore(fileCorsa, pid, ogniMs = OGNI_MS) {
  try {
    const c = spawn(process.execPath, [QUI, fileCorsa, String(pid), String(ogniMs)], { cwd: tmpdir(), stdio: 'ignore', windowsHide: true });
    c.on('error', () => {});
    c.unref();
    return c.pid || 0;
  } catch (_) { return 0; }
}

/** La corsa vive finché il padre è lei: dopo un SIGKILL Linux dà il figlio a un altro, Windows lascia il numero morto. */
function padreVivo(pid) {
  if (process.ppid !== pid) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return !!(e && e.code === 'EPERM'); }
}

if (resolve(process.argv[1] || '') === QUI) {
  const [fileCorsa, p, ogni] = process.argv.slice(2);
  const pid = Number(p);
  const ogniMs = Number(ogni) > 0 ? Number(ogni) : OGNI_MS;
  const giro = () => {
    if (!padreVivo(pid) || !passoDelCampione(fileCorsa, { pid, campionatore: process.pid, ogniMs })) process.exit(0);
    setTimeout(giro, ogniMs);
  };
  setTimeout(giro, ogniMs);
}
