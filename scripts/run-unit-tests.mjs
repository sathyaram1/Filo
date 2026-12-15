// Lanciatore degli unit test: trova da sé i *.test.mjs (un glob sul runner Node 20 non lo espande nessuno) e li passa a
// `node --test` relativi alla root e, se la riga supera il tetto di Windows, a gruppi con un riepilogo unico (#765).
// Zero file = uscita rossa; sul PC dell'owner solo i file che il ramo cambia (lib/unit-sul-pc.mjs). `--list` stampa i file, `--solo` fa girare solo i file dati; ogni altro argomento è un flag di `node --test` o un file in più. Sentinella: tests/unit/unitRunner.test.mjs.

import fs, { existsSync, readdirSync, readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import path, { resolve, dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { lottiPerRigaDiComando, costoArgomentoWindows } from './lib/riga-di-comando.mjs';
import { senzaFirma } from './lib/git-senza-firma.cjs';

const __dirname = dirname(fileURLToPath(import.meta.url));

/** Da QUESTO file, mai da dove è stato lanciato il comando. */
export const REPO_ROOT = resolve(__dirname, '..');

/** `FILO_UNIT_DIR`, `FILO_UNIT_TETTO_RIGA`, `FILO_UNIT_TETTO_FERMO_MS`, `FILO_UNIT_MARGINE_FINITE_MS` e `FILO_UNIT_MARGINE_LAVORO_MS` esistono solo per i test di questo lanciatore. */
export const UNIT_DIR = process.env.FILO_UNIT_DIR
  ? resolve(process.env.FILO_UNIT_DIR)
  : resolve(REPO_ROOT, 'tests', 'unit');

// CreateProcess rifiuta righe oltre 32.767 caratteri (ENAMETOOLONG); il costo per argomento è già stimato per eccesso.
export const TETTO_WINDOWS = 32767;
export const TETTO_RIGA = Number(process.env.FILO_UNIT_TETTO_RIGA) || 30000;

// Relativi alla root, che è la cartella corrente del lancio: un percorso assoluto qui allungherebbe la riga.
const REPORTER_RIEPILOGO = './scripts/lib/riepilogo-unit.mjs';
const REPORTER_AVANZAMENTO = './scripts/lib/avanzamento-unit.mjs';
const PROVE_FINITE = './scripts/lib/prove-finite-unit.mjs';

/** Solo i file dati, con la stessa guardia della corsa intera: la riprova dei rossi sulla fusione (#1063). */
export const SOLO = '--solo';

/** PURA. */
export function isTestFile(name) {
  return /\.test\.mjs$/.test(String(name || ''));
}

/**
 * Ricorsiva anche se oggi la cartella è piatta: raggruppare i test in sottocartelle non deve farne saltare una parte.
 * Percorsi assoluti e ordine stabile: due macchine eseguono gli stessi test nello stesso ordine.
 */
export function collectTestFiles(dir = UNIT_DIR) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch (_) {
    return []; // cartella assente: lo dice il chiamante, non un'eccezione qui
  }
  const out = [];
  for (const e of entries) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) out.push(...collectTestFiles(full));
    else if (e.isFile() && isTestFile(e.name)) out.push(full);
  }
  return out.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/**
 * Relativo alla root, così la riga non cresce col nome della cartella di lavoro; barre normali perché Node 22 legge
 * gli argomenti di `--test` come glob. Un file fuori dalla root resta assoluto. `p`: i percorsi del sistema, o
 * quelli dell'altra piattaforma scelti da una prova. PURA.
 */
export function perLaRiga(file, root = REPO_ROOT, p = path) {
  const r = p.relative(root, file);
  if (!r || r === '..' || r.startsWith(`..${p.sep}`) || p.isAbsolute(r)) return file;
  return r.split(p.sep).join('/');
}

// Da Node 21 `node --test` legge ogni argomento come un modello: un file con quadre o tonde nel nome non girava,
// e l'esito restava verde. Node 20 li prende alla lettera.
export const NODE_LEGGE_MODELLI = Number(process.versions.node.split('.')[0]) >= 21;

/** Il nome preso alla lettera dal modello: ogni carattere speciale chiuso fra quadre. PURA. */
export function allaLettera(arg) {
  return String(arg).replace(/[[\]()*?]/g, (c) => `[${c}]`);
}

/** Le graffe con virgola o `..` si espandono prima di tutto e non c'è modo di chiuderle: quel nome va cambiato. PURA. */
export function nomeNonLanciabile(arg) {
  return /\{[^{}]*(?:,|\.\.)[^{}]*\}/.test(String(arg));
}

/** PURA. */
export function fileArgs(files, root = REPO_ROOT, { modelli = NODE_LEGGE_MODELLI } = {}) {
  return files.map((f) => (modelli ? allaLettera(perLaRiga(f, root)) : perLaRiga(f, root)));
}

/**
 * Gli argomenti per node dei file dati a mano che non sono già fra i trovati. Un modello lo espanderebbe node accanto ai
 * trovati, e a gruppi i file in comune giravano due volte (#1322): si espande qui, e restano i soli file nuovi.
 * `espandi(modello)` dà i percorsi relativi a `root`. PURA salvo `espandi`.
 */
export function argomentiInPiu(posizionali, trovati, { root = REPO_ROOT, modelli = NODE_LEGGE_MODELLI, espandi = (m) => fs.globSync?.(m, { cwd: root }) || [] } = {}) {
  const gia = new Set([...trovati].map((f) => resolve(f)));
  return posizionali.flatMap((p) => {
    const presi = modelli && /[*?[\]{}]/.test(p) ? espandi(p).map((f) => resolve(root, f)) : [];
    if (!presi.length) return gia.has(resolve(root, p)) ? [] : [p];
    return fileArgs(presi.filter((f) => !gia.has(f)), root, { modelli });
  });
}

/** I file di ogni `node --test`, a gruppi la cui riga intera (eseguibile e flag compresi) sta in `tetto`. PURA. */
export function gruppiDiLancio(files, { root = REPO_ROOT, flags = [], execPath = process.execPath, tetto = TETTO_RIGA, modelli = NODE_LEGGE_MODELLI, extra = [] } = {}) {
  const fisso = [execPath, '--test', ...flags].reduce((n, a) => n + costoArgomentoWindows(a), 0);
  return lottiPerRigaDiComando([...fileArgs(files, root, { modelli }), ...extra], tetto, { fisso, costo: costoArgomentoWindows });
}

// Le opzioni di node che prendono il valore nell'argomento dopo: quel valore non è un file di prova.
const CON_VALORE = new Set([
  '--test-reporter', '--test-reporter-destination', '--test-name-pattern', '--test-skip-pattern', '--test-concurrency',
  '--test-timeout', '--test-shard', '--test-coverage-include', '--test-coverage-exclude', '--test-coverage-lines',
  '--test-coverage-branches', '--test-coverage-functions', '--test-global-setup', '--test-isolation',
  '--experimental-test-isolation', '--import', '--require', '-r', '--loader', '--experimental-loader', '--watch-path',
  '--conditions', '-C', '--env-file', '--env-file-if-exists', '--input-type', '--disable-warning',
]);

/**
 * Le opzioni da una parte, i file o modelli dati a mano dall'altra: a gruppi un file fra le opzioni girerebbe in ogni
 * gruppo, e node smette di leggere le opzioni che lo seguono. PURA.
 */
export function separaArgomenti(args) {
  const opzioni = [];
  const posizionali = [];
  for (let i = 0; i < args.length; i++) {
    const a = String(args[i]);
    if (!a.startsWith('-')) { posizionali.push(a); continue; }
    opzioni.push(a);
    if (CON_VALORE.has(a) && i + 1 < args.length) opzioni.push(args[++i]);
  }
  return { opzioni, posizionali };
}

const REPORTER = '--test-reporter';
const DESTINAZIONE = '--test-reporter-destination';
// Un documento intero: a gruppi, su stdout ne uscirebbe uno per gruppo e il tutto non si leggerebbe più.
const DOCUMENTI = new Set(['junit', 'lcov']);

/**
 * Le destinazioni da riunire sostituite da `copia(k)`: i file, che ogni `node --test` riscriverebbe da capo lasciando
 * solo l'ultimo gruppo, e i documenti su stdout. `rapporti` sono le destinazioni chieste, nell'ordine. `accodati` quelle
 * di un formato che non si sa riunire: ci finisce un rapporto per gruppo, e il riepilogo lo deve dire. PURA.
 */
export function rapportiDaRiunire(flags, copia) {
  const reporter = [];
  const destinazioni = [];
  const resto = [];
  for (let i = 0; i < flags.length; i++) {
    const a = flags[i];
    const lista = a === REPORTER || a.startsWith(`${REPORTER}=`) ? reporter
      : a === DESTINAZIONE || a.startsWith(`${DESTINAZIONE}=`) ? destinazioni : null;
    const nome = lista === reporter ? REPORTER : DESTINAZIONE;
    if (!lista || (a === nome && i + 1 >= flags.length)) { resto.push(a); continue; }
    lista.push(a === nome ? flags[++i] : a.slice(nome.length + 1));
  }
  // Come node: un reporter senza destinazione va su stdout; con numeri diversi è node a rifiutare, e i flag restano.
  if (!destinazioni.length && reporter.length === 1) destinazioni.push('stdout');
  if (destinazioni.length !== reporter.length) return { flags, rapporti: [], accodati: [] };
  const rapporti = [];
  const accodati = [];
  const coppie = reporter.flatMap((r, k) => {
    const d = destinazioni[k];
    const daRiunire = d === 'stdout' ? DOCUMENTI.has(r) : d !== 'stderr';
    if (daRiunire) rapporti.push(d);
    if (!DOCUMENTI.has(r)) accodati.push(d);
    return [`${REPORTER}=${r}`, `${DESTINAZIONE}=${daRiunire ? copia(rapporti.length - 1) : d}`];
  });
  return { flags: [...resto, ...coppie], rapporti, accodati };
}

/** Dove sta un rapporto, detto in una frase. PURA. */
export function doveRapporto(d) {
  return d === 'stdout' ? "sull'uscita standard" : d === 'stderr' ? "sull'uscita degli errori" : `in ${d}`;
}

/** I rapporti dei gruppi in uno: dei junit resta un documento solo, gli altri formati si accodano. PURA. */
export function unisciRapporti(testi) {
  const junit = /^\s*(<\?xml[^>]*\?>)\s*<testsuites>([\s\S]*)<\/testsuites>\s*$/;
  const parti = testi.map((t) => String(t).match(junit));
  if (parti.length && parti.every(Boolean)) {
    return `${parti[0][1]}\n<testsuites>${parti.map((p) => p[2]).join('')}</testsuites>\n`;
  }
  return testi.join('');
}

/** `--watch` (anche `--watch-path`): il primo gruppo non finirebbe mai e gli altri non partirebbero. PURA. */
export function chiedeWatch(flags) {
  return flags.some((a) => a === '--watch' || a.startsWith('--watch=') || a.startsWith('--watch-path'));
}

/** La copertura si calcola per processo: a gruppi ne esce una per gruppo. PURA. */
export function chiedeCopertura(flags) {
  return flags.some((a) => a === '--experimental-test-coverage' || a.startsWith('--test-coverage'));
}

/**
 * I flag con un reporter nostro aggiunto su file, senza togliere a stdout quello che ci sarebbe andato: dichiarare un
 * reporter spegne quello predefinito (spec al terminale, tap altrove). `null` se nei flag dati reporter e
 * destinazioni sono in numero diverso: lì non si sa a chi tocchi stdout. PURA.
 */
export function flagsConReporter(flags, nostro, destinazione, { tty = false } = {}) {
  const conta = (nome) => flags.filter((a) => a === nome || a.startsWith(`${nome}=`)).length;
  const reporter = conta('--test-reporter');
  const destinazioni = conta('--test-reporter-destination');
  if (destinazioni && destinazioni !== reporter) return null;
  const visibili = reporter
    ? [...flags, ...Array(reporter - destinazioni).fill('--test-reporter-destination=stdout')]
    : [`--test-reporter=${tty ? 'spec' : 'tap'}`, '--test-reporter-destination=stdout', ...flags];
  return [...visibili, `--test-reporter=${nostro}`, `--test-reporter-destination=${destinazione}`];
}

/** I flag di un gruppo col riepilogo che somma i gruppi. PURA. */
export function flagsConRiepilogo(flags, destinazione, opzioni) {
  return flagsConReporter(flags, REPORTER_RIEPILOGO, destinazione, opzioni);
}

/** I flag col reporter che dice al lanciatore se la corsa va avanti. PURA. */
export function flagsConAvanzamento(flags, destinazione, opzioni) {
  return flagsConReporter(flags, REPORTER_AVANZAMENTO, destinazione, opzioni);
}

// Node conta come annullati i test fermati dal tempo massimo o rimasti a metà quando il file ha smesso di girare (#1322).
const ANNULLATI = new Set(['cancelledByParent', 'testTimeoutFailure']);

/**
 * Somma le righe del reporter del riepilogo di tutti i gruppi, contando come il riepilogo di `node --test`. PURA.
 * Fra i rossi elencati: i test falliti, gli annullati (un appeso è uno di loro) e le suite cadute da sé (hook, corpo);
 * non chi è rosso solo per un figlio.
 */
export function sommaRiepiloghi(gruppi) {
  const t = { test: 0, pass: 0, fail: 0, annullati: 0, saltati: 0, todo: 0, rossi: [] };
  gruppi.forEach((righe, i) => {
    for (const r of righe) {
      const rosso = { gruppo: i + 1, nome: r.nome, file: r.file, riga: r.riga };
      if (r.suite) {
        if (r.esito === 'fail' && r.causa !== 'subtestsFailed') t.rossi.push(rosso);
        continue;
      }
      t.test++;
      if (r.todo) t.todo++;
      else if (r.esito === 'pass') { if (r.skip) t.saltati++; else t.pass++; }
      else if (ANNULLATI.has(r.causa)) { t.annullati++; t.rossi.push({ ...rosso, annullato: true }); }
      else { t.fail++; if (r.causa !== 'subtestsFailed') t.rossi.push(rosso); }
    }
  });
  return t;
}

/** Le righe finali di una suite a gruppi: conti di tutti i gruppi, rossi uno per riga, verdetto. PURA. */
export function testoRiepilogo({ somma, gruppi, file, esiti, interrotto = false, root = REPO_ROOT, rapporti = [], accodati = [], rapportiPersi = [], copertura = false }) {
  // somma null: coi flag dati il reporter del riepilogo non si poteva aggiungere, restano i verdetti dei gruppi.
  const n = esiti.length;
  const rossiGruppi = esiti.map((e, i) => (e === 0 ? 0 : i + 1)).filter(Boolean);
  const conta = (v, uno, tanti) => `${v} ${v === 1 ? uno : tanti}`;
  const extra = !somma ? '' : [['annullato', 'annullati', somma.annullati], ['saltato', 'saltati', somma.saltati], ['da fare', 'da fare', somma.todo]]
    .filter(([, , v]) => v).map(([uno, tanti, v]) => `, ${conta(v, uno, tanti)}`).join('');
  const out = ['', somma
    ? `[test:unit] riepilogo di ${gruppi} gruppi, ${file} file: ${somma.test} test, ${conta(somma.pass, 'passato', 'passati')}, ${conta(somma.fail, 'fallito', 'falliti')}${extra}.`
    : `[test:unit] ${gruppi} gruppi, ${file} file: i conti e i test rossi sono nel riepilogo di ciascun gruppo, sopra.`];
  if (somma && somma.rossi.length) {
    out.push(`[test:unit] test rossi (${somma.rossi.length}):`);
    for (const r of somma.rossi) {
      const dove = r.file ? `${perLaRiga(r.file, root)}${r.riga ? `:${r.riga}` : ''}` : '?';
      // Un file che non si carica è un test col nome del file: ripeterlo non dice niente.
      const soloFile = r.file && resolve(root, String(r.nome)) === resolve(r.file);
      out.push(`  ✖ ${dove}${soloFile ? '' : `  ${r.nome}`}  (gruppo ${r.gruppo}${r.annullato ? ', annullato: non è finito' : ''})`);
    }
  }
  const muti = rossiGruppi.filter((g) => !somma || !somma.rossi.some((r) => r.gruppo === g));
  const scritti = rapporti.filter((d) => !rapportiPersi.includes(d));
  const dove = scritti.length ? `sopra o nel rapporto ${scritti.map(doveRapporto).join(', ')}` : 'sopra';
  if (somma && muti.length) {
    out.push(muti.length > 1
      ? `[test:unit] i gruppi ${muti.join(', ')} sono usciti rossi senza un test rosso registrato: la causa è nella loro uscita, ${dove}.`
      : `[test:unit] il gruppo ${muti[0]} è uscito rosso senza un test rosso registrato: la causa è nella sua uscita, ${dove}.`);
  }
  const riuniti = scritti.filter((d) => !accodati.includes(d));
  if (riuniti.length) out.push(`[test:unit] i rapporti di tutti i gruppi sono riuniti ${riuniti.map(doveRapporto).join(', ')}.`);
  for (const d of accodati.filter((x) => !rapportiPersi.includes(x))) {
    out.push(`[test:unit] ${doveRapporto(d)} c'è un rapporto per gruppo, uno dopo l'altro: i conti di tutta la suite sono in questo riepilogo.`);
  }
  for (const d of rapportiPersi) out.push(`[test:unit] il rapporto chiesto ${doveRapporto(d)} non è stato scritto: il motivo è sopra.`);
  if (copertura) out.push(`[test:unit] la copertura è per gruppo: ${gruppi} conti, ciascuno sui soli file del suo gruppo, nessuno sulla suite intera.`);
  if (interrotto) out.push(`[test:unit] interrotto al gruppo ${n} di ${gruppi}: i gruppi dopo non sono partiti.`);
  const perche = [
    rossiGruppi.length && `${rossiGruppi.length > 1 ? 'gruppi' : 'gruppo'} ${rossiGruppi.join(', ')} di ${gruppi}`,
    !rossiGruppi.length && interrotto && `interrotto al gruppo ${n} di ${gruppi}`,
    rapportiPersi.length && `${rapportiPersi.length > 1 ? 'rapporti non scritti' : 'rapporto non scritto'}`,
  ].filter(Boolean);
  out.push(perche.length ? `[test:unit] ROSSO: ${perche.join('; ')}.` : `[test:unit] verde: ${gruppi} gruppi, ${file} file.`);
  return out.join('\n');
}

// ─── CLI ─────────────────────────────────────────────────────────────────────

// Il testo nostro aspetta di essere scritto prima che parta il figlio: con stdout asincrono (TTY su Windows) i
// titoli dei gruppi finirebbero sotto l'uscita del gruppo stesso.
let canale = process.stdout;
const scrivi = (s) => new Promise((ok) => canale.write(`${s}\n`, ok));

function leggiTesto(file) {
  try { return readFileSync(file, 'utf8'); } catch (_) { return ''; }
}

function righeJson(testo) {
  return testo.split('\n').filter(Boolean).flatMap((l) => {
    try { return [JSON.parse(l)]; } catch (_) { return []; }
  });
}

function leggiRighe(file) {
  try { return righeJson(readFileSync(file, 'utf8')); } catch (_) { return []; }
}

// Il codice provato scrive nella temporanea anche senza chiederla ai test (#717): ogni corsa gliene dà una sua, che se ne
// va con la corsa, e i resti delle corse uccise li toglie chi la crea. Le regole stanno col modulo che le crea, importato
// qui e non in testa perché la copia di questo lanciatore che vive fuori dal repo non ha i test.
// Sentinella: tests/unit/cartelleTemporaneeSiTolgono.test.mjs.
async function temporaneaDellaCorsa() {
  const modulo = join(REPO_ROOT, 'tests', 'helpers', 'percorsi.mjs');
  return existsSync(modulo) ? (await import(pathToFileURL(modulo).href)).temporaneaDellaCorsa() : null;
}

// Un file appeso (col disco pieno, #717; un pacchetto mancante, #1231) è un rosso col suo nome: si chiude lui e la corsa
// va avanti. Il tetto conta il tempo in cui il file non va avanti, non la sua durata: sotto carico un file sano è lento
// ma avanza (#1063).
export const TETTO_FERMO_MS = Number(process.env.FILO_UNIT_TETTO_FERMO_MS) || 20 * 60 * 1000;
// Un file che ha già dato l'esito di tutte le sue prove e non esce lo tiene acceso un figlio rimasto vivo: non c'è più
// niente da aspettare, e il tetto lungo resta per i fermi a metà (#2842.2). Il segnale lo scrive PROVE_FINITE.
export const MARGINE_FINITE_MS = Number(process.env.FILO_UNIT_MARGINE_FINITE_MS) || 60 * 1000;
// Con un timer o un'altra attesa del file ancora accesi può arrivare una prova dopo la pausa, o è un intervallo
// dimenticato: un margine più largo, ma non il tetto lungo (#2997.1).
export const MARGINE_LAVORO_MS = Number(process.env.FILO_UNIT_MARGINE_LAVORO_MS) || 5 * 60 * 1000;
// Solo per le prove di questo lanciatore: l'orologio della guardia N volte più lento del vero, come a macchina carica.
const OROLOGIO_LENTO = Number(process.env.FILO_UNIT_OROLOGIO_LENTO) || 1;
const controlloPer = (tetto) => Math.min(5000, Math.max(100, Math.floor(tetto / 20)));

/** Il tetto di node, che conta la durata del file: solo dove il lanciatore non può guardare l'avanzamento. PURA. */
export function conTettoDiTempo(opzioni) {
  return opzioni.some((a) => a === '--test-timeout' || String(a).startsWith('--test-timeout='))
    ? opzioni : [`--test-timeout=${TETTO_FERMO_MS}`, ...opzioni];
}

/**
 * Un worker in parallelo (#1157) prende la sua parte di CPU: N `node --test` a tutte le CPU insieme fanno rossi i test
 * sensibili ai tempi. `n` = file insieme (0 = decide node); chi lancia con un `--test-concurrency` suo decide lui. PURA.
 */
export function conConcorrenza(opzioni, n = 0) {
  if (opzioni.some((a) => a === '--test-concurrency' || String(a).startsWith('--test-concurrency='))) return opzioni;
  return n > 0 ? [`--test-concurrency=${n}`, ...opzioni] : opzioni;
}

// Importato qui e non in testa per la stessa ragione di temporaneaDellaCorsa: le copie di questo lanciatore che
// portano con sé solo i suoi file (le prove di unit-sulla-fusione) non hanno il modulo, e lì vale node.
async function concorrenzaDelWorker() {
  const modulo = join(__dirname, 'lib', 'dati-worker.mjs');
  if (!existsSync(modulo)) return 0;
  const { datiWorker, concorrenzaUnit } = await import(pathToFileURL(modulo).href);
  const w = datiWorker({ root: REPO_ROOT });
  return w ? concorrenzaUnit(w.paralleli) : 0;
}

const MOTORE_NELLE_PROVE = './scripts/lib/motore-nelle-prove.mjs';

/**
 * Electron mancante o a metà (#1420): nessuna prova lo scarica. Con ELECTRON_OVERRIDE_DIST_PATH `require('electron')`
 * non lancia install.js; il precaricato fa uscire col comando chi apre il binario. `{ avviso, env, flag }`, o null se è
 * pronto o in una copia del lanciatore senza i moduli. `FILO_UNIT_ELECTRON` (la cartella del pacchetto) solo per le
 * prove di questo lanciatore.
 */
async function motoreNonPronto() {
  const modulo = join(__dirname, 'lib', 'motore-electron.mjs');
  if (!existsSync(modulo) || !existsSync(join(REPO_ROOT, MOTORE_NELLE_PROVE))) return null;
  const { statoDelMotore, cartellaDiElectron, testiDelMotore } = await import(pathToFileURL(modulo).href);
  const cartella = process.env.FILO_UNIT_ELECTRON ? resolve(process.env.FILO_UNIT_ELECTRON) : cartellaDiElectron(REPO_ROOT);
  const stato = statoDelMotore({ cartella });
  if (stato.pronto) return null;
  const { avviso, perLaProva } = testiDelMotore(stato);
  const env = { FILO_MOTORE_NON_PRONTO: perLaProva };
  if (stato.dist && !String(process.env.ELECTRON_OVERRIDE_DIST_PATH || '').trim()) env.ELECTRON_OVERRIDE_DIST_PATH = stato.dist;
  return { avviso: `[test:unit] ${avviso}`, env, flag: `--import=${MOTORE_NELLE_PROVE}` };
}

/**
 * I file partiti e non finiti, nell'ordine di partenza. Node scrive l'esito dei file in quell'ordine: il primo è quello
 * che tiene ferma l'uscita, gli altri aspettano lui. PURA.
 */
export function fileInCorso(righe) {
  const finiti = new Set(righe.filter((r) => r.fine).map((r) => r.fine));
  return righe.filter((r) => r.via && !finiti.has(r.via)).map((r) => r.via);
}

/**
 * Dice, a ogni sguardo sul file dell'avanzamento, se la corsa è ferma da oltre il tetto. Il tempo parte dal primo
 * evento: prima node sta ancora partendo, e su una macchina carica partire è lento ma non è un file appeso. PURA.
 */
export function guardiaFermo(tetto = TETTO_FERMO_MS) {
  let visto = 0;
  let dal = null;
  return (dimensione, ora) => {
    if (dimensione !== visto) { visto = dimensione; dal = ora; return false; }
    return dal !== null && ora - dal >= tetto;
  };
}

/**
 * Il tetto per file. Node lascia passare in diretta solo i passi del primo file partito e non finito (degli altri dice
 * solo quando partono e finiscono): l'avanzamento che si vede è il suo. Riceve le righe nuove del reporter
 * dell'avanzamento e dice `{ file }`, i file da chiudere, o `{ tutto: true }`, la corsa da chiudere. PURA.
 * - Il primo si chiude dopo un tetto senza un suo passo.
 * - Se nello stesso tetto non è finito nessun file, con lui si chiudono i partiti da almeno un tetto: in fila dietro
 *   di lui costerebbero un tetto ciascuno (#1231).
 * - Se dopo una chiusura non finisce più nessun file per un altro tetto (per il margine, se il fermo è il primo chiuso:
 *   node --test non risponde, #3075), è ferma la corsa (il disco pieno, #717), o
 *   chiudere non è servito: ma solo se il fermo è un chiuso o è partito qualcosa dopo. Altrimenti la corsa sta finendo
 *   e il fermo è un altro appeso di prima, che si chiude da solo: chiusa la corsa, gli esiti dietro di lui sparivano (#1235).
 * - `.sospetti()`: i chiusi dopo i quali nessun file è finito da sé. Chiusa la corsa senza file in corso, sono loro
 *   che la tenevano ferma, e l'avviso li nomina (#1573).
 * - Le righe `{ finite }` e `{ riprende }` vengono dal file stesso, non da node: un file in corso con le prove finite
 *   da `margine` (per il primo, anche dal suo ultimo passo) si dice in `{ finite: [...] }`, una volta sola; da
 *   `margineLavoro` se il segnale porta del `lavoro` ancora in programma.
 * - Anche `{ passo }` viene dal file stesso. Un file per cui `conPassi` dice sì si chiude dopo un tetto senza un suo
 *   passo, ovunque sia nella fila: dietro al primo node tiene i suoi passi per sé, e ogni appeso aspettava un tetto
 *   intero dopo la chiusura di quello davanti (#3004).
 * - `vero` è l'orologio di chi legge l'avviso, `ora` quello della macchina che decide: `.fermo(f, vero)` dice da quanto
 *   `f` non va avanti, in tempo vero; il rosso dice quello e non il tetto (#1322).
 */
export function guardiaPerFile(tetto = TETTO_FERMO_MS, margine = MARGINE_FINITE_MS, { conPassi = null, margineLavoro = MARGINE_LAVORO_MS } = {}) {
  const partenza = new Map();
  const finiti = new Set();
  const chiusi = new Set();
  const proveFinite = new Map();
  const detteFinite = new Set();
  const passi = new Map();
  const segni = new Map();
  let primo = null;
  let dal = null;
  let ultimaFine = null;
  let chiusiSenzaFine = false;
  let partitiAllaChiusura = 0;
  let sospetti = [];
  const segna = (f, vero) => segni.set(f, Math.max(segni.get(f) ?? -Infinity, vero));
  const giudica = (righe, ora, vero = ora) => {
    for (const r of righe) {
      if (r.via) { if (!partenza.has(r.via)) { partenza.set(r.via, ora); segna(r.via, vero); } }
      else if (r.fine) {
        finiti.add(r.fine);
        if (!chiusi.has(r.fine)) { ultimaFine = ora; chiusiSenzaFine = false; }
      } else if (r.finite) proveFinite.set(r.finite, { da: ora, margine: r.lavoro?.length ? margineLavoro : margine });
      else if (r.riprende) proveFinite.delete(r.riprende);
      else if (r.passo) { passi.set(r.passo, ora); segna(r.passo, vero); }
      else {
        dal = ora;
        // Per chi scrive i suoi passi quelli di node possono essere vecchi, tenuti indietro mentre il primo era fermo.
        if (primo !== null && !conPassi?.(primo)) segna(primo, vero);
      }
    }
    const inCorso = [...partenza.keys()].filter((f) => !finiti.has(f));
    const adesso = inCorso[0] ?? null;
    if (adesso !== primo) { primo = adesso; dal = ora; }
    const finite = inCorso.filter((f) => proveFinite.has(f) && !detteFinite.has(f)
      && ora - Math.max(proveFinite.get(f).da, f === primo ? dal : -Infinity) >= proveFinite.get(f).margine);
    if (finite.length) {
      for (const f of finite) detteFinite.add(f);
      return { finite };
    }
    if (primo === null) return null;
    const fermiDaSe = conPassi
      ? inCorso.filter((f) => conPassi(f) && !chiusi.has(f) && ora - Math.max(partenza.get(f), passi.get(f) ?? -Infinity) >= tetto)
      : [];
    const chiudi = (file) => {
      // Chiuso il primo, node ne scrive l'esito fra un attimo: fino ad allora la corsa non è ferma. Su Windows l'attimo
      // supera uno sguardo, e chiuso senza tetto dai suoi passi lo sguardo dopo chiudeva la corsa intera (#3044).
      if (file.includes(primo)) dal = ora;
      for (const f of file) chiusi.add(f);
      sospetti = chiusiSenzaFine ? [...sospetti, ...file] : file;
      chiusiSenzaFine = true;
      partitiAllaChiusura = partenza.size;
      return { file };
    };
    // Un primo chiuso di cui node non scrive l'esito entro il margine: è node --test che non risponde, e un altro tetto
    // intero non lo sveglia. Su Windows non c'è il segnale dei figli non raccolti, e resta questo (#3075).
    const limite = chiusi.has(primo) ? Math.min(tetto, margine) : tetto;
    if (ora - dal < limite) return fermiDaSe.length ? chiudi(fermiDaSe) : null;
    dal = ora;
    // Un primo coi suoi passi dice da sé se è fermo: gli appesi partiti dopo una chiusura sono appesi nuovi, non la
    // corsa ferma, e chiusa la corsa i sani in coda non partivano più (#1866).
    if (chiusiSenzaFine && (chiusi.has(primo) || (partenza.size > partitiAllaChiusura && !conPassi?.(primo)))) return { tutto: true };
    const muta = ultimaFine === null || ora - ultimaFine >= tetto;
    // Chi scrive i suoi passi si chiude solo per il suo orologio: un sano che avanza non è fermo perché non finisce niente.
    const file = (muta ? inCorso.filter((f) => f === primo || ora - partenza.get(f) >= tetto) : [primo])
      .filter((f) => !conPassi?.(f) || fermiDaSe.includes(f));
    const tutti = [...new Set([...file, ...fermiDaSe])];
    return tutti.length ? chiudi(tutti) : null;
  };
  giudica.sospetti = () => (chiusiSenzaFine ? [...sospetti] : []);
  giudica.fermo = (f, vero) => (segni.has(f) ? Math.max(0, vero - segni.get(f)) : null);
  // Il rosso dice il margine con cui il file è stato chiuso: deciso qui sopra, non ricalcolato (#2997.2).
  giudica.margine = (f) => proveFinite.get(f)?.margine ?? null;
  return giudica;
}

/** Un lavoro fisso per il processore: quanto ci mette dice quanto la macchina è carica adesso. */
export function misuraLavoro() {
  const t = performance.now();
  let x = 0;
  for (let i = 0; i < 2e6; i++) x += Math.sqrt(i);
  return performance.now() - t + (x < 0 ? 1 : 0);
}

/**
 * Un orologio che va alla velocità della macchina: il tempo passato si divide per quanto il lavoro fisso è più lento
 * del più veloce visto. Sulla macchina carica un file sano rallenta con lei, uno appeso no (#1063). PURA salvo `misura`.
 */
export function orologioMacchina({ misura = misuraLavoro, ora = () => performance.now() } = {}) {
  let migliore = Infinity;
  let prima = null;
  let tempo = 0;
  return () => {
    const d = Math.max(misura(), 1e-3);
    migliore = Math.min(migliore, d);
    const adesso = ora();
    if (prima !== null) tempo += (adesso - prima) / (d / migliore);
    prima = adesso;
    return tempo;
  };
}

/** PURA. */
function durataDetta(ms) {
  // Sotto il minuto in secondi: arrotondati, 30 secondi diventavano «1 minuto».
  const minuti = Math.round(ms / 60000);
  return ms >= 60000 ? `${minuti} minut${minuti === 1 ? 'o' : 'i'}` : `${Math.round(ms / 1000)} secondi`;
}

/**
 * `fermoMs`: da quanto è ferma la corsa; `fermi`: da quanto è fermo ciascun file, in tempo vero (#1322). Gli altri
 * chiusi insieme dicono il loro. PURA.
 */
export function testoFermo(inCorso, fermoMs, root = REPO_ROOT, { fermi = {} } = {}) {
  if (!inCorso.length) return `[test:unit] ROSSO: per ${durataDetta(fermoMs)} non è andato avanti niente, e la corsa è stata chiusa.`;
  const tempo = (f) => durataDetta(fermi[f] ?? fermoMs);
  const [fermo, ...altri] = inCorso;
  const righe = [`[test:unit] ROSSO: ${perLaRiga(fermo, root)} non è andato avanti per ${tempo(fermo)}, e la corsa è stata chiusa.`];
  if (altri.length) righe.push(`[test:unit] chiusi insieme, senza esito: ${altri.map((f) => `${perLaRiga(f, root)} (fermo da ${tempo(f)})`).join(', ')}.`);
  return righe.join('\n');
}

/** I file chiusi dal tetto per file, uno per riga, ciascuno col suo tempo fermo; la corsa intanto è andata avanti. PURA. */
export function testoFileChiusi(chiusi, fermoMs, root = REPO_ROOT, { fermi = {} } = {}) {
  return chiusi.map((f) => `[test:unit] ROSSO: ${perLaRiga(f, root)} non è andato avanti per ${durataDetta(fermi[f] ?? fermoMs)} ed è stato chiuso; gli altri file sono andati avanti.`).join('\n');
}

/**
 * I file chiusi perché, finite le prove, non uscivano, ognuno col margine con cui la guardia l'ha chiuso (`margini`, per
 * file); `figli` i processi che il file vedeva vivi, `lavori` il lavoro ancora in programma (un timer…). PURA.
 */
export function testoFileFiniti(chiusi, margini, root = REPO_ROOT, figli = {}, { lavori = {} } = {}) {
  const chi = (f) => [
    figli[f]?.length && `questi processi figli rimasti vivi: ${figli[f].join('; ')}`,
    lavori[f]?.length && `attese del file rimaste accese (${lavori[f].join(', ')})`,
  ].filter(Boolean).join(', e ');
  return chiusi.map((f) => `[test:unit] ROSSO: ${perLaRiga(f, root)} ha dato l'esito di tutte le sue prove ma per `
    + `${durataDetta(margini[f])} non è uscito: `
    + `${chi(f) ? `lo tenevano acceso ${chi(f)}.` : 'lo teneva acceso qualcosa rimasto aperto, di solito un processo figlio.'}`
    + ' È stato chiuso; gli altri file sono andati avanti.').join('\n');
}

/**
 * Chiude il `node --test` `c` con l'albero intero: chiuso da solo, lascerebbe vivi i figli appesi. `subito`: per un
 * genitore che non risponde, il SIGTERM lo gestirebbe il suo ciclo, fermo (#3075).
 */
export function chiudiAlbero(c, { subito = false } = {}) {
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(c.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  } else {
    // Fuori da Windows SIGKILL non scende ai figli: si prendono dall'elenco finché sono ancora sotto di lui.
    const forza = () => {
      if (c.exitCode !== null || c.signalCode !== null) return;
      const r = spawnSync('ps', ['-A', '-o', 'pid=,ppid='], { encoding: 'utf8', timeout: 60_000 });
      const albero = r.status === 0 ? discendenti(leggiProcessi(r.stdout), [c.pid]) : [c.pid];
      for (const pid of albero.includes(c.pid) ? albero : [c.pid, ...albero]) {
        try { process.kill(pid, 'SIGKILL'); } catch (_) { /* già uscito */ }
      }
    };
    if (subito) { forza(); return; }
    // node --test chiude i suoi figli al SIGTERM; il SIGKILL resta per un genitore che non risponde più.
    c.kill('SIGTERM');
    setTimeout(forza, 30_000).unref();
  }
}

/** `radici` e tutti i loro discendenti in `lista` ({ pid, ppid }), dall'alto. PURA. */
export function discendenti(lista, radici) {
  const out = [];
  const coda = [...radici];
  while (coda.length) {
    const pid = coda.shift();
    if (out.includes(pid)) continue;
    out.push(pid);
    for (const x of lista) if (x.ppid === pid) coda.push(x.pid);
  }
  return out;
}

/** I figli di `padre` usciti e non ancora raccolti, dalle righe «pid ppid stato» di ps. PURA. */
export function zombiDi(testo, padre) {
  return String(testo || '').split(/\r?\n/).flatMap((l) => {
    const m = l.match(/^\s*(\d+)\s+(\d+)\s+(\S+)/);
    return m && Number(m[2]) === padre && m[3].startsWith('Z') ? [Number(m[1])] : [];
  });
}

/**
 * Un `node --test` che per `margine` non raccoglie un figlio uscito ha il ciclo fermo: non scriverà più niente, e il
 * tetto sull'avanzamento lo aspetterebbe intero, con l'orologio rallentato dal suo stesso giro a vuoto (#3075). PURA.
 */
export function guardiaRaccolta(margine) {
  const visti = new Map();
  return (zombi, ora) => {
    for (const pid of [...visti.keys()]) if (!zombi.includes(pid)) visti.delete(pid);
    for (const pid of zombi) if (!visti.has(pid)) visti.set(pid, ora);
    return [...visti.values()].some((da) => ora - da >= margine);
  };
}

function figliNonRaccolti(pid) {
  // Su Windows un processo uscito non aspetta il padre: il segnale non esiste, e resta il tetto sull'avanzamento.
  if (process.platform === 'win32') return [];
  const r = spawnSync('ps', ['-A', '-o', 'pid=,ppid=,stat='], { encoding: 'utf8', timeout: 60_000 });
  return r.status === 0 ? zombiDi(r.stdout, pid) : [];
}

/** PURA. */
export function testoRunnerAppeso(inCorso, margineMs, root = REPO_ROOT) {
  const file = inCorso.length ? ` In corso, senza esito: ${inCorso.map((f) => perLaRiga(f, root)).join(', ')}.` : '';
  return `[test:unit] ROSSO: node --test non raccoglieva da ${durataDetta(margineMs)} un suo processo già uscito: era appeso lui, `
    + `e la corsa è stata chiusa.${file}`;
}

/**
 * Una riga rossa scritta dai testi qui sopra, per chi legge il registro (rossi-unit, misura-k): `{ file }`, i file che
 * nomina ([] per la corsa ferma senza un file), o null se non è una di loro. Sentinella: tests/unit/rossiUnit.test.mjs. PURA.
 */
export function rigaRossaDelLanciatore(riga) {
  const r = String(riga || '').trim();
  const elenco = (s) => s.split(', ').map((f) => f.replace(/\s+\(fermo da [^)]*\)$/, '').trim()).filter(Boolean);
  const chiusi = r.match(/^\[test:unit\] chiusi insieme, senza esito: (.+?)\.?$/);
  if (chiusi) return { file: elenco(chiusi[1]) };
  if (/^\[test:unit\] ROSSO: per .+? non è andato avanti niente/.test(r)) return { file: [] };
  const uno = r.match(/^\[test:unit\] ROSSO: (.+?) (?:non è andato avanti per |ha dato l'esito di tutte le sue prove)/);
  if (uno) return { file: [uno[1]] };
  if (!/^\[test:unit\] ROSSO: node --test non raccoglieva .*era appeso lui/.test(r)) return null;
  const inCorso = r.match(/ In corso, senza esito: (.+?)\.$/);
  return { file: inCorso ? elenco(inCorso[1]) : [] };
}

/** Le righe «pid ppid riga di comando» dell'elenco dei processi, in { pid, ppid, riga }. PURA. */
export function leggiProcessi(testo) {
  return String(testo || '').split(/\r?\n/).flatMap((l) => {
    const m = l.match(/^\s*(\d+)\s+(\d+)(?:\s(.*))?$/);
    return m ? [{ pid: Number(m[1]), ppid: Number(m[2]), riga: m[3] || '' }] : [];
  });
}

/**
 * I processi da chiudere per fermare `file`: il figlio di `padre` (il `node --test`) che lo esegue, riconosciuto dal
 * percorso intero sulla sua riga di comando, e i suoi discendenti. Coi percorsi di Windows barre e maiuscole non
 * contano. PURA.
 */
export function processiDelFile(lista, padre, file, { root = REPO_ROOT, p = path } = {}) {
  const win = p.sep === '\\';
  const norma = (s) => (win ? String(s).replace(/\\/g, '/').toLowerCase() : String(s));
  const nomi = [...new Set([file, perLaRiga(file, root, p)])].map(norma);
  const nomina = (riga) => {
    const r = norma(riga);
    return nomi.some((n) => {
      for (let i = r.indexOf(n); i !== -1; i = r.indexOf(n, i + 1)) {
        const fine = i + n.length;
        if ((i === 0 || ' "\'/'.includes(r[i - 1])) && (fine === r.length || ' "\''.includes(r[fine]))) return true;
      }
      return false;
    });
  };
  return discendenti(lista, lista.filter((x) => x.ppid === padre && nomina(x.riga)).map((x) => x.pid));
}

/** Chiude il solo processo che esegue `file`, coi suoi figli: node lo dà rosso e va avanti. false se non l'ha chiuso. */
function chiudiFile(c, file) {
  if (process.platform === 'win32') {
    // Solo i figli diretti del node --test: i loro discendenti li chiude /T.
    const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      '[Console]::OutputEncoding = [Text.Encoding]::UTF8; '
      + `Get-CimInstance Win32_Process -Filter 'ParentProcessId=${c.pid}' | ForEach-Object { '{0} {1} {2}' -f $_.ProcessId, $_.ParentProcessId, $_.CommandLine }`],
    { encoding: 'utf8', windowsHide: true, timeout: 60_000 });
    const figli = r.status === 0 ? processiDelFile(leggiProcessi(r.stdout), c.pid, file) : [];
    return figli.filter((pid) => spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }).status === 0).length > 0;
  }
  // -ww: righe di comando intere, anche quando l'uscita non va a un terminale.
  const r = spawnSync('ps', ['-A', '-ww', '-o', 'pid=,ppid=,command='], { encoding: 'utf8', timeout: 60_000 });
  const pids = r.status === 0 ? processiDelFile(leggiProcessi(r.stdout), c.pid, file) : [];
  return pids.filter((pid) => { try { process.kill(pid, 'SIGKILL'); return true; } catch (_) { return false; } }).length > 0;
}

/**
 * Chi è la sessione che lancia i test: non arriva ai test. In una routine li faceva misurare il consumo vero, che finiva
 * nei corpi confrontati e nelle cartelle di prova: rossi anche su main, solo lì (#949.1). Il processo di Claude Code e la
 * sua epoca dicono se la sessione è ripartita (#2571.1): letti dal vero, la veglia di una prova vedeva ripartenze finte.
 * Chi serve un test lo mette lui.
 */
export const IDENTITA_SESSIONE = Object.freeze(['FILO_ROUTINE', 'FILO_ROUTINE_TICKET', 'FILO_ROUTINE_ROLE', 'FILO_TRANSCRIPT', 'FILO_SESSION_ID', 'CLAUDE_PID', 'CLAUDE_CODE_WORKER_EPOCH']);

/**
 * Le cartelle che i test troverebbero della sessione anche senza variabili, sostituite da cartelle loro: il transcript più
 * recente di Claude (#730.6), il clone di filo-security dove `aspetta` conta i processi del worker (#2562). E la fine della
 * sessione cloud che li lancia (#3108): vicino alla fine il canale non darebbe biglietti e finish:check si accorcerebbe. PURA.
 */
export const cartelleDeiTest = (temp) => ({ CLAUDE_CONFIG_DIR: join(temp, 'claude-dei-test'), FILO_SERVER_CLONE: join(temp, 'filo-security-dei-test'), FILO_DURATA_SESSIONE_MIN: '0' });

/** L'ambiente dei test. PURA. */
export function ambientePerITest(base, temp = '') {
  // Le manopole di questo lanciatore non arrivano ai test: la sua sentinella guarda i valori veri. Il motore non
  // pronto lo decide ogni corsa da sé: quello di una corsa esterna non vale per un lanciatore lanciato da una prova.
  const { FILO_UNIT_DIR: _d, FILO_UNIT_TETTO_RIGA: _t, FILO_UNIT_TETTO_FERMO_MS: _f, FILO_UNIT_MARGINE_FINITE_MS: _m, FILO_UNIT_MARGINE_LAVORO_MS: _l, FILO_UNIT_FINITE: _n, FILO_UNIT_OROLOGIO_LENTO: _o, FILO_UNIT_ELECTRON: _e, FILO_MOTORE_NON_PRONTO: _p, ...env } = base || {};
  for (const k of IDENTITA_SESSIONE) delete env[k];
  if (temp) Object.assign(env, { TMPDIR: temp, TEMP: temp, TMP: temp, ...cartelleDeiTest(temp) });
  return senzaFirma(env);
}

/**
 * Con `avanzamento` (il file del suo reporter) un file fermo per `tetto` si chiude da solo, e la corsa prosegue; se
 * chiuderlo non riesce, o non va avanti niente, si chiude la corsa e `fermo` dice chi era fermo. Ci passa anche una
 * prova che fa girare altri file (#1214). `raccogli`: l'uscita torna nell'esito invece che al terminale. `finite`: il
 * file dove i file di prova dicono di aver finito le prove (PROVE_FINITE, nei flag di chi chiama); chi le ha finite e
 * non esce si chiude dopo `margine`, e torna in `finiti`.
 */
export const lanciaSorvegliato = (args, { env, avanzamento = null, finite = null, tetto = TETTO_FERMO_MS, margine = MARGINE_FINITE_MS, margineLavoro = MARGINE_LAVORO_MS, raccogli = false } = {}) => new Promise((ok) => {
  // I test si aspettano la root come cartella corrente, come quando li lanciava npm.
  const c = spawn(process.execPath, args, { stdio: raccogli ? 'pipe' : 'inherit', cwd: REPO_ROOT, env: finite ? { ...(env || process.env), FILO_UNIT_FINITE: finite } : env });
  const uscita = { stdout: [], stderr: [] };
  if (raccogli) for (const k of Object.keys(uscita)) c[k].on('data', (d) => uscita[k].push(d));
  const raccolto = () => (raccogli ? { stdout: Buffer.concat(uscita.stdout).toString('utf8'), stderr: Buffer.concat(uscita.stderr).toString('utf8') } : {});
  let fermo = null;
  let appeso = null;
  const chiusi = [];
  const finiti = [];
  const figli = {};
  const lavori = {};
  const margini = {};
  const fermi = {};
  let ferma = null;
  let dimensione = -1;
  let cambiata = performance.now();
  let eFermo = guardiaFermo(tetto);
  // I passi li scrive il precaricato di PROVE_FINITE, solo nei file di prova.
  const fileFermo = guardiaPerFile(tetto, margine, { conPassi: finite ? isTestFile : null, margineLavoro });
  const macchina = avanzamento && orologioMacchina();
  const tempo = () => macchina() / OROLOGIO_LENTO;
  let passiVisti = 0;
  const letti = new Map();
  const righeNuove = (file) => {
    let testo = '';
    try { testo = readFileSync(file, 'utf8'); } catch (_) { /* nessuno ha ancora scritto niente */ }
    const giaLetti = letti.get(file) || 0;
    const intere = testo.lastIndexOf('\n') + 1;
    letti.set(file, Math.max(giaLetti, intere));
    return { testo, nuove: intere > giaLetti ? righeJson(testo.slice(giaLetti, intere)) : [] };
  };
  // Sull'orologio vero: quello della macchina lo rallenta anche il giro a vuoto di chi si aspetta.
  const nonRaccoglie = guardiaRaccolta(margine);
  const guardia = avanzamento && setInterval(() => {
    if (nonRaccoglie(figliNonRaccolti(c.pid), performance.now())) {
      clearInterval(guardia);
      const inCorso = fileInCorso(leggiRighe(avanzamento));
      fermo = inCorso.length ? inCorso : fileFermo.sospetti();
      appeso = margine;
      chiudiAlbero(c, { subito: true });
      return;
    }
    const { testo, nuove } = righeNuove(avanzamento);
    const ora = tempo();
    const vero = performance.now();
    // Una prova che rilancia file veri col suo ambiente li fa scrivere qui, col percorso dei nostri: quei segnali
    // chiudevano il file vero appena partito, senza esiti (#1866). Valgono solo quelli dei file del nostro node --test.
    const segnali = finite ? righeNuove(finite).nuove.filter((r) => r.da === c.pid) : [];
    // Un passo di un file che non è il primo node non lo scrive nell'avanzamento, ma la corsa sta andando avanti (#1866).
    passiVisti += segnali.filter((r) => r.passo).length;
    const avanti = testo.length + passiVisti;
    if (avanti !== dimensione) { dimensione = avanti; cambiata = vero; }
    for (const r of segnali) {
      if (!r.finite) continue;
      figli[r.finite] = Array.isArray(r.figli) ? r.figli : [];
      lavori[r.finite] = Array.isArray(r.lavoro) ? r.lavoro : [];
    }
    const giudizio = fileFermo([...nuove, ...segnali], ora, vero);
    const tempoFermo = (lista) => { for (const f of lista) fermi[f] ??= fileFermo.fermo(f, vero) ?? undefined; };
    const tutto = eFermo(avanti, ora);
    if (giudizio?.finite) {
      // Uno che non si chiude è uscito da sé nel frattempo, o resta al tetto lungo: la corsa non si ferma per lui.
      const riusciti = giudizio.finite.filter((f) => chiudiFile(c, f));
      finiti.push(...riusciti);
      for (const f of riusciti) margini[f] = fileFermo.margine(f);
      if (riusciti.length) eFermo = guardiaFermo(tetto);
      return;
    }
    const daChiudere = giudizio?.file?.filter((f) => !chiusi.includes(f)) || [];
    if (daChiudere.length) {
      // Tutti provati, anche dopo un no: chi è chiuso è un rosso col suo nome comunque vada.
      const riusciti = daChiudere.filter((f) => chiudiFile(c, f));
      chiusi.push(...riusciti);
      tempoFermo(riusciti);
      if (riusciti.length === daChiudere.length) {
        // Node scrive l'esito dei file chiusi fra un attimo: fino ad allora la corsa non è ferma.
        eFermo = guardiaFermo(tetto);
        return;
      }
    }
    if (!giudizio && !tutto) return;
    clearInterval(guardia);
    const inCorso = fileInCorso(leggiRighe(avanzamento));
    fermo = inCorso.length ? inCorso : fileFermo.sospetti();
    ferma = vero - cambiata;
    tempoFermo(fermo);
    chiudiAlbero(c);
  }, controlloPer(Math.min(tetto, margine)));
  const fuoriDalFermo = (lista) => lista.filter((f) => !(fermo || []).includes(f));
  const fine = (esito) => { if (guardia) clearInterval(guardia); ok({ ...esito, chiusi: fuoriDalFermo(chiusi), finiti: fuoriDalFermo(finiti), figli, lavori, margini, fermi, ferma, ...raccolto() }); };
  c.on('error', (error) => fine({ error }));
  c.on('close', (status, signal) => fine({ status, signal, fermo, appeso }));
});

const lancia = (args, temp, { avanzamento = null, finite = null } = {}, piu = {}) => lanciaSorvegliato(args, { env: { ...ambientePerITest(process.env, temp), ...piu }, avanzamento, finite });

/** L'avviso di una corsa chiusa: un file fermo, o node --test appeso lui (`appeso`, il margine dopo cui si è visto). PURA. */
export const testoDelFermo = (r) => (r.appeso ? testoRunnerAppeso(r.fermo, r.appeso)
  : testoFermo(r.fermo, r.ferma ?? TETTO_FERMO_MS, REPO_ROOT, { fermi: r.fermi || {} }));

const testoChiusi = (r) => [
  r.finiti.length && testoFileFiniti(r.finiti, r.margini, REPO_ROOT, r.figli, { lavori: r.lavori }),
  r.chiusi.length && testoFileChiusi(r.chiusi, TETTO_FERMO_MS, REPO_ROOT, { fermi: r.fermi || {} }),
].filter(Boolean).join('\n');

async function main() {
  const argv = process.argv.slice(2);
  const listOnly = argv.includes('--list');
  const solo = argv.includes(SOLO);
  const flags = argv.filter((a) => a !== '--list' && a !== SOLO);

  let files = solo ? separaArgomenti(flags).posizionali.map((p) => resolve(REPO_ROOT, p)) : collectTestFiles();
  // Sul PC dell'owner la cartella intera no: quello che è arrivato da main senza il suo sì gira su GitHub (D-185).
  // Con `FILO_UNIT_LONTANE=0` i file li ha scelti chi lancia (la prova sulla fusione): niente regola, niente libreria.
  if (!solo && !process.env.FILO_UNIT_DIR && process.env.FILO_UNIT_LONTANE !== '0' && files.length) {
    const { unitLontane, unitDelRamo, testoSulPc } = await import('./lib/unit-sul-pc.mjs');
    if (unitLontane(REPO_ROOT)) {
      const scelta = unitDelRamo(REPO_ROOT, files);
      console.error(testoSulPc(scelta, files.length));
      if (scelta.errore) { process.exitCode = 1; return; }
      if (!scelta.file.length) { process.exitCode = 0; return; }
      files = scelta.file;
    }
  }
  if (!files.length) {
    console.error(solo ? `[test:unit] ${SOLO} senza file da lanciare: mi fermo.` : `[test:unit] nessun file *.test.mjs sotto ${UNIT_DIR}: mi fermo.`);
    console.error('[test:unit] zero test eseguiti non è un successo — controlla la cartella.');
    process.exitCode = 1;
    return;
  }

  if (listOnly) {
    for (const f of files) console.log(f);
    // `exitCode` e non `exit()`: su Windows lo stdout verso una pipe è asincrono, e uscire di colpo troncherebbe l'elenco.
    process.exitCode = 0;
    return;
  }

  if (NODE_LEGGE_MODELLI) {
    const persi = files.filter((f) => nomeNonLanciabile(perLaRiga(f)));
    if (persi.length) {
      console.error('[test:unit] questi file hanno nel nome graffe che node --test espande come un modello, e non girerebbero:');
      for (const f of persi) console.error(`  ${perLaRiga(f)}`);
      console.error('[test:unit] togli la virgola o i due punti fra le graffe dal nome: mi fermo.');
      process.exitCode = 1;
      return;
    }
  }

  // Una libreria nuova del lock arriva prima delle prove che la usano (#1572); le prove del lanciatore stesso no.
  if (!process.env.FILO_UNIT_DIR) {
    try {
      const { allineaPerLeProve } = await import('./lib/pacchetti.mjs');
      allineaPerLeProve(REPO_ROOT, { prefisso: '[test:unit]' });
    } catch (e) {
      console.log(`[test:unit] controllo dei pacchetti saltato: ${e && e.message ? e.message : e}`);
    }
  }

  const temp = await temporaneaDellaCorsa();

  // Dentro la temporanea della corsa: interrotta, il suo nome è l'unico che la pulizia del giorno dopo riconosce.
  const cartella = mkdtempSync(join(temp || tmpdir(), 'filo-unit-'));
  // I gruppi si contano coi flag del riepilogo già dentro: sono i più lunghi che la riga potrà portare.
  const destinazione = (i) => join(cartella, `gruppo-${String(i + 1).padStart(4, '0')}.jsonl`);
  const copia = (i) => (k) => join(cartella, `rapporto-${k + 1}-gruppo-${String(i + 1).padStart(4, '0')}`);
  const avanzamento = (i) => join(cartella, `avanzamento-${String(i + 1).padStart(4, '0')}.jsonl`);
  const { opzioni: dateDaChiLancia, posizionali } = separaArgomenti(flags);
  const motore = await motoreNonPronto();
  const date = [...(motore ? [motore.flag] : []), ...conConcorrenza(dateDaChiLancia, await concorrenzaDelWorker())];
  const tty = !!process.stdout.isTTY;
  const extra = argomentiInPiu(posizionali, files);
  const utente = (i) => rapportiDaRiunire(date, copia(i));
  const flagsGruppo = (i) => flagsConRiepilogo(utente(i).flags, destinazione(i), { tty });
  // Con --watch la corsa sta ferma apposta; coi reporter che non si sanno appaiare, o in una copia del lanciatore senza
  // il suo reporter, resta il tetto di node.
  const guarda = !chiedeWatch(flags) && existsSync(join(REPO_ROOT, REPORTER_AVANZAMENTO));
  const conFinite = guarda && existsSync(join(REPO_ROOT, PROVE_FINITE));
  const finite = (i) => join(cartella, `finite-${String(i + 1).padStart(4, '0')}.jsonl`);
  const lancioDi = (i, base) => {
    const conGuardia = guarda && flagsConAvanzamento(base, avanzamento(i), { tty });
    if (!conGuardia) return { flags: conTettoDiTempo(base), avanzamento: null, finite: null };
    return conFinite
      ? { flags: [`--import=${PROVE_FINITE}`, ...conGuardia], avanzamento: avanzamento(i), finite: finite(i) }
      : { flags: conGuardia, avanzamento: avanzamento(i), finite: null };
  };
  const flagsDi = (i) => lancioDi(i, flagsGruppo(i) || utente(i).flags);
  const gruppi = gruppiDiLancio(files, { flags: flagsDi(0).flags, extra });
  const tanti = gruppi.length > 1;
  const rapporti = utente(0).rapporti;
  // Con un documento su stdout, stdout porta solo quello: le nostre righe vanno su stderr.
  if (tanti && rapporti.includes('stdout')) canale = process.stderr;
  if (motore) await new Promise((ok) => (rapporti.includes('stdout') ? process.stderr : canale).write(`${motore.avviso}\n`, ok));
  const envMotore = motore?.env || {};

  try {
    if (!tanti) {
      // Un gruppo solo: l'uscita è quella di un `node --test` qualunque, riepilogo compreso.
      const l = lancioDi(0, date);
      const r = await lancia(['--test', ...l.flags, ...gruppi[0]], temp, l, envMotore);
      if (testoChiusi(r)) await scrivi(`\n${testoChiusi(r)}`);
      if (r.fermo) {
        await scrivi(testoDelFermo(r));
        process.exitCode = 1;
        return;
      }
      if (r.error) console.error(`[test:unit] non sono riuscito a lanciare node: ${r.error.message}`);
      // Ucciso da un segnale: non è un successo, e `status` in quel caso è null.
      process.exitCode = r.error || r.status === null ? 1 : r.status || (r.chiusi.length || r.finiti.length ? 1 : 0);
      return;
    }

    if (chiedeWatch(flags)) {
      console.error(`[test:unit] ${files.length} file vanno in ${gruppi.length} gruppi, e --watch non finisce mai il primo: gli altri non partirebbero.`);
      console.error('[test:unit] per guardare dei test mentre li cambi, lancia node --test --watch sui loro file.');
      process.exitCode = 1;
      return;
    }
    await scrivi(`[test:unit] ${files.length} file in ${gruppi.length} gruppi: tutti insieme non stanno in una riga di comando di Windows.`);
    const esiti = [];
    let interrotto = false;
    for (const [i, gruppo] of gruppi.entries()) {
      await scrivi(`\n[test:unit] gruppo ${i + 1} di ${gruppi.length} (${gruppo.length} file)`);
      const l = flagsDi(i);
      const r = await lancia(['--test', ...l.flags, ...gruppo], temp, l, envMotore);
      if (testoChiusi(r)) await scrivi(`\n${testoChiusi(r)}`);
      // Un file fermo è un rosso del suo gruppo, non un'interruzione: i gruppi dopo partono.
      if (r.fermo) { await scrivi(testoDelFermo(r)); esiti.push(1); continue; }
      if (r.error) {
        console.error(`[test:unit] non sono riuscito a lanciare node per il gruppo ${i + 1}: ${r.error.message}`);
        esiti.push(1);
        continue;
      }
      // Ucciso da un segnale (Ctrl+C, timeout): non è un successo, e i gruppi dopo non partono.
      if (r.status === null) { esiti.push(1); interrotto = i + 1 < gruppi.length; break; }
      esiti.push(r.status || (r.chiusi.length || r.finiti.length ? 1 : 0));
    }
    // Relative alla root come per node, che gira lì.
    const rapportiPersi = [];
    for (const [k, dest] of rapporti.entries()) {
      const testo = unisciRapporti(esiti.map((_, i) => leggiTesto(copia(i)(k))));
      if (dest === 'stdout') { await new Promise((ok) => process.stdout.write(testo, ok)); continue; }
      try {
        writeFileSync(resolve(REPO_ROOT, dest), testo);
      } catch (e) {
        console.error(`[test:unit] non sono riuscito a scrivere il rapporto in ${dest}: ${e.message}`);
        rapportiPersi.push(dest);
      }
    }
    const somma = flagsGruppo(0) ? sommaRiepiloghi(esiti.map((_, i) => leggiRighe(destinazione(i)))) : null;
    await scrivi(testoRiepilogo({
      somma, gruppi: gruppi.length, file: files.length, esiti, interrotto, rapporti, accodati: utente(0).accodati, rapportiPersi,
      copertura: chiedeCopertura(flags),
    }));
    // `exitCode` e non `exit()`, come sopra: l'ultima riga non deve perdersi.
    process.exitCode = esiti.find((e) => e !== 0) ?? (rapportiPersi.length ? 1 : 0);
  } finally {
    // Su Windows un figlio appena uscito tiene ancora la cartella dei rapporti: resta nella temporanea della corsa, che
    // se ne va con lei, e l'esito della suite non cambia (#1063).
    try { rmSync(cartella, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (_) { /* vedi sopra */ }
  }
}

// Solo se invocato come script, non quando importato dai test.
if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  main();
}
