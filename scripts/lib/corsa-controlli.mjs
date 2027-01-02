// Il segno di finish:check in corso, nella cartella git (#2571): una corsa interrotta non lo toglie, e chi viene dopo sul
// suo ramo (aspetta, la veglia, il lancio seguente) sa cosa si è fermato, in che fase, con quanta memoria e se la sessione
// è ripartita. Il segno non sa con quale segnale: niente numeri d'uscita. Regole: tests/unit/processoUcciso.test.mjs.

import { readFileSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { gitIn } from './branch-integrity.mjs';
import {
  accanto, avviaCampionatore, campioneDellaCorsa, FILE_CAMPIONE, FILE_IN_CORSO, leggiJson, OGNI_MS, passoDelCampione, QUOTA_VICINA, scriviJson,
} from './campione-memoria.mjs';
import { gb, leggiFile, letturaMemoria, ripartito, testoMemoria, uccisiPerMemoria } from './memoria-contenitore.mjs';
import { rigaPerGuasto } from './riga-del-guasto.mjs';

export const FILE_CORSA = 'filo-controlli-in-corso.json';

// Un guasto finisce fra virgolette doppie in una riga di comando e nelle note; lo usano anche i testi della veglia.
export const pulito = (t) => rigaPerGuasto(t);
/** Un'ora del guasto, da millisecondi o da una data ISO: sempre nella stessa forma. PURA. */
export const oraUtc = (t) => {
  const ms = typeof t === 'number' ? t : Date.parse(String(t || ''));
  return Number.isFinite(ms) ? `${new Date(ms).toISOString().slice(11, 19)} UTC` : 'ora ignota';
};

export function fileCorsa(root) {
  const r = gitIn(root)(['rev-parse', '--git-path', FILE_CORSA]);
  return r.ok && r.out ? resolve(root, r.out) : '';
}

function ramoDi(root) {
  const r = gitIn(root)(['rev-parse', '--abbrev-ref', 'HEAD']);
  return r.ok ? r.out : '';
}

/**
 * Apre il segno della corsa: `fase(nome)` lo aggiorna, l'uscita normale lo toglie, `bilancio()` dice la memoria da
 * quando è partita. I segnali non si intercettano: durante una prova lanciata in modo sincrono il gestore non girerebbe
 * fino alla sua fine, e la corsa fermata andrebbe avanti; un segno col processo morto dice già «interrotta».
 * Il campionatore (#3048) è un processo a parte per lo stesso motivo: un timer qui dentro si fermerebbe con le prove.
 */
export function apriCorsa(root, {
  sha = '', ramo = ramoDi(root), proc = process, ora = () => new Date().toISOString(), memoria = letturaMemoria,
  ogniMs = OGNI_MS, campionatore = avviaCampionatore,
} = {}) {
  const file = fileCorsa(root);
  const segno = { pid: proc.pid, sha, ramo, inizio: ora(), fase: 'avvio', faseDa: ora(), memoria: memoria() };
  // Intero o niente: un segno letto a metà di un cambio di fase varrebbe «corsa finita» per il campionatore.
  const scrivi = () => { if (file) scriviJson(file, segno); };
  scrivi();
  const fileCampione = accanto(file, FILE_CAMPIONE);
  // Dove la memoria non si legge (Mac, Windows) il campione non direbbe niente; e campiona solo il padre della corsa.
  const leggibile = Number.isFinite(segno.memoria && segno.memoria.usataMb) || Number.isFinite(segno.memoria && segno.memoria.disponibileMb);
  if (file && leggibile && proc.pid === process.pid) {
    const figlio = campionatore(file, proc.pid, ogniMs);
    passoDelCampione(file, { pid: proc.pid, memoria, ora, campionatore: figlio, ogniMs });
  }
  let finale = null;
  const passate = [];
  proc.on('exit', () => {
    if (!file) return;
    finale = campioneDellaCorsa(file, segno);
    for (const f of [file, fileCampione]) { try { unlinkSync(f); } catch (_) { /* già tolto */ } }
  });
  return {
    file,
    fase(nome) { passate.push([segno.fase, segno.faseDa]); segno.fase = String(nome || ''); segno.faseDa = ora(); scrivi(); },
    // Quanto è durata ogni fase: è la misura di quanto aspetta chi lavora (#4475).
    durate: () => [...passate, [segno.fase, segno.faseDa], ['', ora()]]
      .map(([nome, da], i, t) => (t[i + 1] ? `${nome} ${Math.round((Date.parse(t[i + 1][1]) - Date.parse(da)) / 1000)} s` : '')).filter(Boolean).join(', '),
    bilancio: () => {
      const picco = piccoDelCampione(finale || campioneDellaCorsa(file, segno));
      return `${testoMemoria(memoria(), segno.memoria)}${picco ? `; ${picco} nei campioni` : ''}`;
    },
  };
}

/** Il processo `pid` è vivo ed è ancora finish:check (dopo un riavvio il numero può essere di un altro). */
export function corsaViva(pid, leggi = leggiFile) {
  try { process.kill(pid, 0); } catch (e) { return !!(e && e.code === 'EPERM'); }
  const cmd = leggi(`/proc/${pid}/cmdline`);
  return cmd === null ? true : /finish-local/.test(cmd);
}

/**
 * Il segno di una corsa morta senza finire, o null: nessun segno, la corsa vive ancora, o è di un altro ramo (il clone
 * passa da un lavoro all'altro, e il segno di quello prima non è del worker di adesso).
 */
export function corsaInterrotta(root, { file = fileCorsa(root), viva = corsaViva, ramo = () => ramoDi(root) } = {}) {
  if (!file) return null;
  let s = null;
  try { s = JSON.parse(readFileSync(file, 'utf8')); } catch (_) { return null; }
  if (!s || typeof s !== 'object' || !Number.isInteger(s.pid)) return null;
  if (s.ramo && s.ramo !== ramo()) return null;
  return viva(s.pid) ? null : { ...s, campione: campioneDellaCorsa(file, s) };
}

/**
 * La corsa di questo ramo per il battito (#3248): processo e se vive, fase e da quando, partenza, lo spec in corso da più
 * tempo (un percorso solo: il server accetta solo quella forma) e quanti altri. null senza un segno del ramo. Il guasto
 * della corsa lo scrive solo chi sopravvive: questo arriva anche se muore tutto.
 */
export function corsaPerBattito(root, { file = fileCorsa(root), viva = corsaViva, ramo = () => ramoDi(root) } = {}) {
  const s = file ? leggiJson(file) : null;
  if (!s || typeof s !== 'object' || !Number.isInteger(s.pid)) return null;
  if (s.ramo && s.ramo !== ramo()) return null;
  const ms = (t) => { const n = Date.parse(String(t || '')); return Number.isFinite(n) ? n : undefined; };
  const out = { pid: s.pid, fase: String(s.fase || ''), faseDaMs: ms(s.faseDa), inizioMs: ms(s.inizio), viva: !!viva(s.pid) };
  const inCorso = leggiJson(accanto(file, FILE_IN_CORSO));
  // Gli spec scritti in una fase di prima sono di un lotto già finito.
  if (inCorso && Array.isArray(inCorso.spec) && inCorso.spec.length && ms(inCorso.ora) >= (out.faseDaMs || 0)) {
    const daDi = (n) => ms(inCorso.da && inCorso.da[n]);
    const spec = inCorso.spec.map(String).sort((a, b) => (daDi(a) ?? Infinity) - (daDi(b) ?? Infinity));
    out.spec = spec[0];
    out.specDaMs = daDi(spec[0]);
    if (spec.length > 1) out.specAltri = spec.length - 1;
  }
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out;
}

const dove = (p) => (p.spec && p.spec.length ? ` durante ${p.spec.map(pulito).join(', ')}` : p.fase ? ` in fase ${pulito(p.fase)}` : '');
const usata = (p) => (Number.isFinite(p.usataMb) ? `${gb(p.usataMb)}${Number.isFinite(p.tettoMb) ? ` su ${gb(p.tettoMb)}` : ''}` : 'memoria non letta');

/** Il momento del campione con più memoria usata, in una frase; '' senza. PURA. */
export function piccoDelCampione(c) {
  const p = c && c.picco;
  return p ? `picco ${usata(p)} alle ${oraUtc(p.ora)}${dove(p)}` : '';
}

/** La memoria dei comandi oltre la quota del tetto. PURA. */
export function vicinaAlTetto(p) {
  return !!p && Number.isFinite(p.usataMb) && Number.isFinite(p.tettoMb) && p.tettoMb > 0 && p.usataMb >= QUOTA_VICINA * p.tettoMb;
}

/**
 * Com'era la memoria prima che la corsa si fermasse, dal campione su disco: prima il giudizio (vicina o lontana dal
 * tetto, con lo spec), poi picco, ultimo campione, figli di finish:check e picco del kernel. '' senza campione. PURA.
 */
export function testoCampione(c) {
  if (!c || !c.ultimo) return '';
  const { picco, ultimo, piccoAlbero } = c;
  const ogni = Number.isFinite(c.ogniMs) ? `, uno ogni ${Math.max(1, Math.round(c.ogniMs / 1000))} s` : '';
  const parti = [];
  if (piccoAlbero && Number.isFinite(piccoAlbero.alberoMb)) parti.push(`finish:check e i suoi processi al massimo ${gb(piccoAlbero.alberoMb)} alle ${oraUtc(piccoAlbero.ora)}${dove(piccoAlbero)}`);
  if (Number.isFinite(c.piccoComandiMb)) parti.push(`picco del kernel per i comandi ${gb(c.piccoComandiMb)}, cache compresa`);
  const numeri = [piccoDelCampione(c), `ultimo campione alle ${oraUtc(ultimo.ora)}: ${usata(ultimo)}${dove(ultimo)}`, ...parti].filter(Boolean).join('; ');
  const quota = `${Math.round(QUOTA_VICINA * 100)}%`;
  let giudizio = 'memoria senza un tetto noto';
  if (vicinaAlTetto(picco)) {
    giudizio = `la memoria era VICINA AL TETTO (oltre il ${quota})${dove(picco)}: la causa probabile è la memoria della prova, non il contenitore`;
  } else if (picco && Number.isFinite(picco.tettoMb)) {
    giudizio = `la memoria è rimasta sotto il ${quota} del tetto fino all'ultimo campione: non spiega l'interruzione, salvo un picco più rapido di un campione`;
  }
  return `campione su disco (${c.campioni || 1} letture${ogni}): ${giudizio}; ${numeri}`;
}

// Due avvii più vicini di così sono lo stesso: i tick di /proc e l'arrotondamento al secondo.
const SCARTO_MS = 5000;

/** L'avvio del contenitore, dalla lettura di adesso, viene dopo `daMs`? PURA. */
export function avviatoDopo(memoria, daMs) {
  return !!memoria && Number.isFinite(memoria.avvioS) && Number.isFinite(daMs) && memoria.avvioS * 1000 > daMs + SCARTO_MS;
}

/** Il contenitore è ripartito dopo `daMs`, o fra `prima` e `memoria`? PURA. */
function contenitoreRipartito(memoria, prima, daMs) {
  const avvio = memoria && memoria.avvioS;
  if (!Number.isFinite(avvio)) return false;
  if (prima && Number.isFinite(prima.avvioS)) return Math.abs(avvio - prima.avvioS) * 1000 > SCARTO_MS;
  return avviatoDopo(memoria, daMs);
}

/**
 * La memoria spiega la fermata (#4028)? Sì con processi uccisi, prima (dall'ultimo campione) o dopo la ripartenza, o con
 * l'ultimo campione vicino al tetto. I contatori ripartiti da zero contano dal nuovo avvio. PURA.
 */
export function memoriaCEntra(memoria, corsa = null) {
  const prima = (corsa && corsa.memoria) || null;
  const ultimo = (corsa && corsa.campione && corsa.campione.ultimo) || null;
  const uccisi = uccisiPerMemoria(memoria, prima && ripartito(memoria, prima) ? null : prima) === true
    || (!!prima && uccisiPerMemoria(ultimo, prima) === true);
  return uccisi || vicinaAlTetto(ultimo);
}

/**
 * Dov'era il lavoro quando il contenitore è ripartito, per chi lo riprende (#4028): l'ora, la fase dei controlli e com'era
 * la memoria. PURA.
 */
export function testoRipartenza({ memoria, corsa = null, passoMs = NaN } = {}) {
  const visto = corsa ? testoCampione(corsa.campione) : '';
  return pulito(`Il contenitore è ripartito da solo alle ${oraUtc(memoria.avvioS * 1000)}, dopo l'ultimo passo del worker (${oraUtc(passoMs)}), e la memoria non lo spiega. `
    + `${corsa ? `finish:check era in ${doveDellaCorsa(corsa)}; ${visto || 'nessun campione della memoria'}.` : 'finish:check non girava: nessun campione della memoria.'}`);
}

/**
 * La sessione di Claude Code che ospitava il processo (#2571.1): 'ripartita' (epoca del lavoratore cresciuta, o il
 * Claude Code di adesso nato dopo la partenza), 'stessa' (lo stesso processo, nato prima), '' se non si sa (fuori da
 * Claude Code, o chi legge è un'altra sessione). PURA.
 */
export function sessioneDellaCorsa(memoria, prima, daMs) {
  if (!memoria) return '';
  const { epoca, claudePid: pid, claudeAvvioS: avvio } = memoria;
  if (prima && Number.isFinite(prima.epoca) && Number.isFinite(epoca) && epoca > prima.epoca) return 'ripartita';
  if (Number.isFinite(avvio) && Number.isFinite(daMs) && avvio * 1000 > daMs + SCARTO_MS) return 'ripartita';
  if (!Number.isFinite(pid)) return '';
  if (prima && Number.isFinite(prima.claudePid)) return prima.claudePid === pid ? 'stessa' : '';
  return Number.isFinite(avvio) && Number.isFinite(daMs) ? 'stessa' : '';
}

const STESSA = 'la sessione di Claude Code che l\'ha lanciato è la stessa, ancora viva: l\'ha fermato lei (lo strumento che ferma i comandi, il tempo massimo del comando, un sotto-agente fermato o interrotto) o un colpo mirato al processo';

/** Perché si è fermato, per quanto si legge: ripartenze del contenitore, della sessione o dei comandi, memoria. PURA. */
function causaDellUccisione(memoria, prima, daMs, campione = null) {
  if (contenitoreRipartito(memoria, prima, daMs)) {
    return `il contenitore è ripartito alle ${oraUtc(memoria.avvioS * 1000)}, dopo la partenza: i contatori della memoria ripartono da zero${campione ? ', e com\'era prima lo dice il campione su disco' : ' e non dicono se prima è stata la memoria'}`;
  }
  const sessione = sessioneDellaCorsa(memoria, prima, daMs);
  const contatori = ripartito(memoria, prima);
  const perMemoria = contatori ? null : uccisiPerMemoria(memoria, prima);
  if (sessione === 'ripartita') {
    const ora = Number.isFinite(memoria.claudeAvvioS) ? ` alle ${oraUtc(memoria.claudeAvvioS * 1000)}` : '';
    const epoca = prima && Number.isFinite(prima.epoca) && Number.isFinite(memoria.epoca) && memoria.epoca !== prima.epoca ? ` (epoca del lavoratore da ${prima.epoca} a ${memoria.epoca})` : '';
    return `la sessione di Claude Code è ripartita${ora}${epoca}, dopo la partenza: con lei muoiono tutti i suoi comandi e i suoi sotto-agenti${perMemoria === true ? '; prima il kernel aveva ucciso processi per memoria' : ''}`;
  }
  if (contatori) return 'i contatori delle uccisioni per memoria sono tornati indietro (i comandi sono ripartiti): non dicono se è stata la memoria';
  if (perMemoria === true) return 'il kernel ha ucciso processi per memoria';
  if (perMemoria === null) return sessione === 'stessa' ? `memoria non leggibile; ${STESSA}` : 'causa non leggibile (fermato a mano, al tempo massimo del comando o da un colpo da fuori)';
  if (sessione === 'stessa') return `nessun processo ucciso per memoria e ${STESSA}`;
  const avvioNoto = memoria && Number.isFinite(memoria.avvioS) && ((prima && Number.isFinite(prima.avvioS)) || Number.isFinite(daMs));
  return avvioNoto
    ? 'nessun processo ucciso per memoria e il contenitore non è ripartito: fermato da chi l\'ha lanciato (a mano, o al tempo massimo del comando) o da un colpo da fuori dei comandi (la sessione o l\'harness)'
    : 'nessun processo ucciso per memoria: fermato da chi l\'ha lanciato (a mano, o al tempo massimo del comando) o da un colpo da fuori dei comandi (la sessione, l\'harness o un riavvio del contenitore)';
}

function guasto(programma, titolo, { memoria = null, prima = null, daMs = NaN, coda = '', campione = null } = {}) {
  const nome = String(programma || 'worker').toLowerCase().replace(/[^a-z0-9._-]/g, '') || 'worker';
  const visto = testoCampione(campione);
  return pulito(`guasto: strumento ${nome}: ${titolo}: ${causaDellUccisione(memoria, prima, daMs, visto ? campione : null)}; ${testoMemoria(memoria, prima)}.${visto ? ` Prima, ${visto}.` : ''}${coda ? ` ${coda}` : ''}`);
}

/**
 * Il guasto di un processo fermato, col gruppo davanti (`guasto: strumento <programma>`): `cosa` è quello che girava,
 * `codice` l'uscita letta dal risultato dello strumento (NaN se non si sa: allora niente numero), `memoria` la lettura
 * di adesso, `prima` quella di quando è partito e `daMs` quando è partito, se la lettura di allora manca. PURA.
 */
export function testoUcciso({ programma = 'worker', cosa = '', codice = NaN, memoria = null, prima = null, daMs = NaN, coda = '' } = {}) {
  const titolo = `${Number.isFinite(codice) ? `processo ucciso (${codice})` : 'processo interrotto'}${cosa ? ` durante ${pulito(cosa)}` : ''}`;
  return guasto(programma, titolo, { memoria, prima, daMs, coda });
}

const doveDellaCorsa = (segno) => `fase ${pulito(segno.fase) || 'ignota'} dalle ${oraUtc(segno.faseDa)}, partito alle ${oraUtc(segno.inizio)} su ${String(segno.sha || '').slice(0, 8) || 'commit ignoto'}`;
export const PREFISSO_CORSA = 'guasto: strumento finish-check: ';
const TITOLO_CORSA = 'finish:check interrotto senza finire ';

/** Il guasto di una corsa di finish:check rimasta a metà: interrotta, mai un numero che il segno non sa. PURA. */
export function guastoDellaCorsa(segno, memoria, coda = '') {
  return guasto('finish-check', `${TITOLO_CORSA}(${doveDellaCorsa(segno)})`, {
    memoria, prima: segno.memoria || null, daMs: Date.parse(String(segno.inizio || '')), coda, campione: segno.campione || null,
  });
}

/**
 * Cosa fa il worker che trova la sua corsa interrotta: niente, se l'ha fermata lui; col tetto più largo, se l'ha fermata
 * il tempo massimo; altrimenti rilanciarla una volta, poi il guasto già scritto. PURA.
 */
export function testoPerIlWorker(segno, memoria) {
  const g = guastoDellaCorsa(segno, memoria);
  return `La corsa di finish:check si è interrotta senza finire ${g.slice(PREFISSO_CORSA.length + TITOLO_CORSA.length)}\n`
    + 'Se l\'hai fermata tu (lo strumento che ferma i comandi in sottofondo, Ctrl+C) non è un guasto: rilanciala solo se ti serve ancora. '
    + 'Se l\'ha fermata il tempo massimo del comando, rilanciala in sottofondo col tetto più largo.\n'
    + 'Altrimenti rilanciala una volta, in sottofondo: gli spec già verdi su questo contenuto non si rifanno. Se si interrompe di nuovo, non insistere: '
    + `rilascia col guasto, così:\n  --guasto "${g}"`;
}
