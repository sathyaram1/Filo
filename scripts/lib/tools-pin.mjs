// tools-pin.mjs — gli strumenti del giro NON vivono sul ramo che il giro lavora.
//
// IL GUASTO CHE TOGLIE (24 agosto)
//   Un giro di routine scarica la versione aggiornata del progetto, ma appena si
//   mette al lavoro sposta la cartella sul ramo di QUEL feedback. Da quel
//   momento ogni file del progetto è quello del ramo: strumenti del giro e
//   ricette dei ruoli compresi. Un ramo aperto due giorni prima si porta dietro
//   gli strumenti di due giorni prima.
//
//   Costo osservato: il battito automatico, aggiunto il 23, non esisteva sul
//   ramo del 22. Il secondo lavoratore del giro ha eseguito lo strumento
//   vecchio, che quel battito non lo avvia. Nessun errore, nessuna traccia: quel
//   codice semplicemente non fa quella cosa. Quaranta minuti di suite in
//   silenzio, il server ha dato il giro per morto e ne ha acceso un altro sopra,
//   e alla consegna il lavoro è stato rifiutato. Un'ora persa, per la seconda
//   volta in tre giorni, con la correzione già in produzione.
//
//   È una categoria, non un caso: lo strumento che SORVEGLIA il lavoro è la
//   stessa cosa che il lavoro MODIFICA. Ogni ritocco agli strumenti non varrà
//   per i rami già aperti, oggi e ogni volta in futuro.
//
// IL RIMEDIO
//   Il preflight — che gira per primo, sulla versione aggiornata, prima che
//   qualunque ramo venga aperto — COPIA gli strumenti e le ricette fuori dal
//   progetto. Da lì in poi il giro esegue quella copia, che nessuna operazione
//   su git può toccare.
//
//   La copia si ricorda da sola dove sta il progetto vero (`.filo-repo-root`),
//   così nessuno deve passarselo di mano in mano: è la stessa scelta del
//   marcatore del biglietto, e per lo stesso motivo — quello che deve succedere
//   sempre non si chiede a chi lavora.

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

// Fuori da Windows un process.exit subito dopo la stampa perdeva, senza errore, ciò che in una pipe passava i primi
// 64 KB (#2234): la scrittura diventa bloccante. Sta qui perché ogni strumento con uscite lunghe carica questo file.
for (const s of [process.stdout, process.stderr]) s._handle?.setBlocking?.(true);

const HERE = dirname(fileURLToPath(import.meta.url));

/**
 * La radice degli strumenti CHE STANNO GIRANDO — non quella del progetto.
 * Se dispatch è la copia fissata, questa è la copia; se è quello del repo,
 * questa è il repo. Le due cose coincidono in locale e divergono in cloud, ed è
 * esattamente la distinzione che mancava.
 */
export const TOOLS_ROOT = process.env.FILO_TOOLS_ROOT
  ? resolve(process.env.FILO_TOOLS_ROOT)
  : resolve(HERE, '..', '..');

/**
 * Quello che si copia. Non solo gli strumenti e le ricette: anche i moduli che
 * gli strumenti IMPORTANO, o la copia non sa girare.
 *
 * È il rilievo che ha bocciato la prima versione: mancava la configurazione
 * degli accessi, e il preflight lanciato dalla copia usciva con "guasto",
 * accusando la rete invece della copia incompleta — e "guasto" per
 * l'orchestratore vuol dire chiudere il giro senza ritentare.
 *
 * La regola per chi aggiunge roba qui: se uno strumento del giro lo importa,
 * ci va. Il controllo che lo inchioda esegue il preflight DALLA COPIA.
 */
export const PINNED_PATHS = [
  'scripts',
  'routines',
  // I moduli condivisi che gli strumenti caricano (cifratura dei feedback,
  // macchina a stati, thread).
  'src/shared',
  // La configurazione degli accessi, che il canale verso il database legge.
  'src/main/auth',
  // Il campanello che avvisa l'owner quando una fusione resta in attesa.
  'src/main/services/mergeApprovalSignal.js',
];

const REPO_MARK = '.filo-repo-root';
const ORIGIN_MARK = '.filo-origine';
// Il commit intero da cui viene la copia: lo confronta con main chi decide se la sessione è vecchia (#1796).
const COMMIT_MARK = '.filo-commit';
// Questi strumenti hanno già preso un biglietto: il primo della sessione non si nega (lib/strumenti-vecchi.mjs).
const LAVORO_MARK = '.filo-lavoro-preso';

const leggiMarca = (toolsRoot, nome) => {
  try {
    const f = resolve(toolsRoot, nome);
    return existsSync(f) ? String(readFileSync(f, 'utf8') || '').trim() : '';
  } catch (_) {
    return '';
  }
};

/** Da dove viene questa copia (ramo e commit), se lo ha registrato. */
export function pinnedOrigin(toolsRoot = TOOLS_ROOT) {
  return leggiMarca(toolsRoot, ORIGIN_MARK);
}

/** Lo sha intero del commit da cui la copia è stata fissata, '' se non lo sa (strumenti del repo, o copia vecchia). */
export function pinnedCommit(toolsRoot = TOOLS_ROOT) {
  const sha = leggiMarca(toolsRoot, COMMIT_MARK);
  return /^[0-9a-f]{40}$/i.test(sha) ? sha : '';
}

/** Segna che questa copia ha preso un biglietto. Solo su una copia fissata: gli strumenti del repo non si sporcano. */
export function segnaLavoroPreso(toolsRoot = TOOLS_ROOT, adesso = new Date()) {
  if (!pinnedCommit(toolsRoot)) return false;
  try {
    writeFileSync(resolve(toolsRoot, LAVORO_MARK), `${adesso.toISOString()}\n`, 'utf8');
    return true;
  } catch (_) {
    return false;
  }
}

export function lavoroGiaPreso(toolsRoot = TOOLS_ROOT) {
  return !!leggiMarca(toolsRoot, LAVORO_MARK);
}

/**
 * Dove finisce la copia: fuori dal progetto, per costruzione.
 * `FILO_TOOLS_DIR` esiste per i test, che non devono scrivere nella cartella
 * che un giro vero potrebbe star usando.
 */
export function pinnedDir() {
  const scelta = String(process.env.FILO_TOOLS_DIR || '').trim();
  return scelta ? resolve(scelta) : resolve(tmpdir(), 'filo-strumenti');
}

/**
 * Copia gli strumenti fuori dal progetto e ricorda dove sta il progetto.
 *
 * Un fallimento qui NON è un intoppo da ignorare, e chi chiama lo tratta come
 * guasto che ferma il giro: proseguire vorrebbe dire eseguire gli strumenti del
 * ramo di lavoro, cioè il guasto che questa copia esiste per togliere — e
 * quello non si vede finché non è costato un'ora di lavoro. Meglio un giro
 * saltato di un giro che lavora con gli attrezzi sbagliati.
 *
 * @returns {{ ok: boolean, dir: string, why: string }}
 */
export function pinTools(repoRoot, { dest = pinnedDir(), origine = '', da = repoRoot, commit = '' } = {}) {
  const progetto = resolve(repoRoot);
  // `da` diverso dal progetto: la copia di un worker nasce dagli strumenti
  // dell'orchestratore, non dal suo clone, che è già sul ramo (#1157).
  const src = resolve(da);
  // La copia di un worker eredita il commit di quella da cui nasce: è la stessa versione degli strumenti.
  const daCommit = /^[0-9a-f]{40}$/i.test(String(commit)) ? String(commit) : pinnedCommit(src);
  if (resolve(dest) === src) return { ok: false, dir: '', why: 'destinazione uguale alla sorgente' };
  // NON si fissa sopra la copia che sta girando adesso. Non è prudenza: a
  // metà giro il progetto è aperto sul ramo di lavoro, quindi ricopiare da lì
  // sovrascriverebbe gli strumenti buoni con quelli del ramo — il guasto che
  // questa copia esiste per togliere, eseguito dalle nostre mani. (E su Windows
  // fallirebbe comunque, perché è la cartella da cui il processo sta girando.)
  if (resolve(dest) === TOOLS_ROOT) {
    return { ok: true, dir: TOOLS_ROOT, why: 'già fissati' };
  }
  try {
    for (const p of PINNED_PATHS) {
      if (!existsSync(resolve(src, p))) return { ok: false, dir: '', why: `manca ${p}` };
    }
    // Si riparte puliti: una copia vecchia rimasta lì sarebbe di nuovo il
    // difetto che questo file viene a togliere, con un'altra faccia.
    rmSync(dest, { recursive: true, force: true });
    mkdirSync(dest, { recursive: true });
    for (const p of PINNED_PATHS) {
      // Anche i singoli file: la cartella che li conterrà va creata a mano,
      // perché la copia non risale da sola.
      mkdirSync(dirname(resolve(dest, p)), { recursive: true });
      cpSync(resolve(src, p), resolve(dest, p), { recursive: true });
    }
    writeFileSync(resolve(dest, REPO_MARK), `${progetto}\n`, 'utf8');
    // Da DOVE viene questa copia. Serve a chi legge i log: una copia presa da
    // un checkout non aggiornato riporterebbe indietro gli strumenti con
    // un'altra causa, e senza questa riga non si distinguerebbe.
    if (origine) writeFileSync(resolve(dest, ORIGIN_MARK), `${origine}\n`, 'utf8');
    if (daCommit) writeFileSync(resolve(dest, COMMIT_MARK), `${daCommit}\n`, 'utf8');
    return { ok: true, dir: dest, why: 'copiati' };
  } catch (e) {
    return { ok: false, dir: '', why: String((e && e.message) || e) };
  }
}

/**
 * La copia di un worker in parallelo (#1157): `filo-strumenti-<n>` accanto a
 * quella dell'orchestratore. Una cartella a testa, così ripinnare un worker non
 * toglie gli strumenti da sotto l'orchestratore o da sotto un altro worker.
 */
export function pinnedDirWorker(n, base = pinnedDir()) {
  const i = Number(n);
  if (!Number.isInteger(i) || i < 1 || i > 99) throw new Error(`indice del worker non valido: ${n}`);
  return `${resolve(base)}-${i}`;
}

/** Strumenti del worker `n`, presi da quelli che girano adesso, con `.filo-repo-root` = il suo clone. */
export function pinWorkerTools(clone, n, { da = TOOLS_ROOT, base = pinnedDir(), origine = '' } = {}) {
  let dest;
  try { dest = pinnedDirWorker(n, base); } catch (e) { return { ok: false, dir: '', why: e.message }; }
  return pinTools(clone, { dest, da, origine });
}

/**
 * Il progetto a cui questi strumenti si riferiscono, se sono una copia fissata.
 * '' quando gli strumenti sono quelli del repo (in locale, o prima del pin).
 */
export function repoMarkFile(toolsRoot = TOOLS_ROOT) {
  return resolve(toolsRoot, REPO_MARK);
}

export function pinnedRepoRoot(toolsRoot = TOOLS_ROOT) {
  try {
    const f = repoMarkFile(toolsRoot);
    if (!existsSync(f)) return '';
    const v = String(readFileSync(f, 'utf8') || '').trim();
    return v && existsSync(v) ? resolve(v) : '';
  } catch (_) {
    return '';
  }
}

/**
 * Il repo su cui lavora uno strumento, regola unica per tutti (#2917.1): la variabile esplicita, poi il clone a cui è
 * fissata la copia degli strumenti che girano, poi la cartella di quegli strumenti. Sentinella: tests/unit/repoDelLavoro.test.mjs.
 */
export function repoDelLavoro({ env = process.env, toolsRoot = TOOLS_ROOT } = {}) {
  if (env.FILO_REPO_ROOT) return resolve(env.FILO_REPO_ROOT);
  return pinnedRepoRoot(toolsRoot) || resolve(HERE, '..', '..');
}

/**
 * Le ricette dicono `node scripts/…` perché è così che si leggono. Quando gli
 * strumenti sono altrove, quel percorso porterebbe di nuovo dentro il ramo: qui
 * viene riscritto in assoluto, una volta sola, nel momento in cui la ricetta
 * viene consegnata.
 *
 * PURA. A strumenti non fissati non tocca niente: il testo resta quello scritto.
 */
export function absolutizeRecipe(text, toolsRoot = TOOLS_ROOT, repoRoot = '') {
  const t = String(text || '');
  if (!t) return t;
  const tools = resolve(toolsRoot);
  if (repoRoot && resolve(repoRoot) === tools) return t;
  // Le virgolette servono: in cloud la cartella temporanea può avere spazi.
  const base = tools.replace(/\\/g, '/');
  return t.replace(/\bnode\s+scripts\/([A-Za-z0-9._/-]+)/g, `node "${base}/scripts/$1"`);
}

/**
 * Un pezzo stampato, coi comandi riscritti come nelle ricette. Un JSON resta com'è: dentro c'è testo di altri
 * (il feedback), e le virgolette aggiunte romperebbero la busta. PURA.
 */
export function absolutizePrinted(chunk, toolsRoot = TOOLS_ROOT, repoRoot = '') {
  if (typeof chunk !== 'string' || !/\bnode\s+scripts\//.test(chunk)) return chunk;
  if (/^\s*[[{]/.test(chunk)) {
    try { JSON.parse(chunk); return chunk; } catch (_) { /* testo che comincia con una parentesi */ }
  }
  return absolutizeRecipe(chunk, toolsRoot, repoRoot);
}

const OUTPUT_MARK = Symbol.for('filo.absolutizeOutput');

/**
 * Da qui ogni testo che il processo stampa passa da absolutizePrinted, scritto dallo strumento o arrivato dal server
 * (istruzioni, motivi di rifiuto) (#763). La chiama all'avvio ogni strumento che le ricette nominano (sentinella in
 * tests/unit/toolsPin.test.mjs). A strumenti non fissati non tocca niente.
 */
export function absolutizeOutput(repoRoot = '', { toolsRoot = TOOLS_ROOT, streams = [process.stdout, process.stderr] } = {}) {
  const repo = repoRoot || pinnedRepoRoot(toolsRoot);
  if (!repo || resolve(repo) === resolve(toolsRoot)) return false;
  for (const s of streams) {
    if (!s || typeof s.write !== 'function' || s[OUTPUT_MARK]) continue;
    const write = s.write;
    s.write = (chunk, ...rest) => write.call(s, absolutizePrinted(chunk, toolsRoot, repo), ...rest);
    s[OUTPUT_MARK] = true;
  }
  return true;
}
