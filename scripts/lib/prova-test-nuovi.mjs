// La prova del test nuovo, senza modello (#2505): i casi nuovi o cambiati del ramo corsi senza il lavoro (rosso atteso) e
// con (verde atteso). Non decide niente: scrive l'esito che la consegna porta. Prove: tests/unit/provaTestNuovi.test.mjs.

import { execFileSync, spawnSync } from './lanci-nascosti.cjs';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { confrontaCasi, PROVE_APP, PROVE_SERVER } from './conta-prove.mjs';
import { preparaLancioElectron } from './schermo-virtuale.mjs';
import { conBashDiGit, senzaFirma } from './git-senza-firma.cjs';
import { ambienteColNode, nodeDelProgetto } from './node-del-progetto.cjs';
import { conReteChiusa } from './prove-senza-rete.cjs';
import { chiaviDeiGiri } from './memoria-prova-nuovi.mjs';
import '../../src/shared/consegna.js';

export const VERSIONE = 1;
const NOME_GIRO = { senza: 'senza il lavoro', con: 'con il lavoro', stretto: 'verde senza il lavoro, riprovo coi moduli di prova di main' };
// Uno spec lento sta sotto i dieci minuti; oltre, il file conta come «errore», non come rosso.
const TETTO_FILE_MS = 20 * 60 * 1000;

function git(root, args, input) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['pipe', 'pipe', 'pipe'], ...(input ? { input } : {}) });
}
const mostra = (root, rev, f) => { try { return git(root, ['show', `${rev}:${f}`]); } catch (_) { return null; } };

/**
 * I file di prova toccati fra base e punta coi loro casi aggiunti o cambiati; le prove di un giro di verifica no.
 * `prove`: PROVE_APP o PROVE_SERVER. → [{ file, tipo, casi: [titolo] }]
 */
export function testNuoviDelRamo(root, base, head, { prove = PROVE_APP } = {}) {
  const out = git(root, ['diff', '--name-status', '-M', '-z', base, head, '--', prove.cartella]).split('\0').filter(Boolean);
  const voci = [];
  for (let i = 0; i < out.length; i++) {
    const st = out[i];
    const file = st.startsWith('R') || st.startsWith('C') ? out[i += 2] : out[i += 1];
    const prima = st.startsWith('R') || st.startsWith('C') ? out[i - 1] : file;
    if (st.startsWith('D')) continue;
    const tipo = prove.tipo(file);
    if (tipo !== 'unit' && tipo !== 'spec') continue;
    const c = confrontaCasi(mostra(root, base, prima) || '', mostra(root, head, file) || '');
    const casi = [...c.aggiunti, ...c.toccati];
    if (casi.length) voci.push({ file, tipo, casi });
  }
  return voci;
}

/**
 * I file sotto la cartella delle prove che il ramo aggiunge o cambia, divisi: `prove` (spec, unit, giri) e `moduli` (piloti,
 * aiutanti, fixture), che possono essere il lavoro stesso (#2946). → { prove: [file], moduli: [file] }
 */
export function fileDiProvaDelRamo(root, base, head, { prove = PROVE_APP } = {}) {
  const tutti = git(root, ['diff', '--name-only', '--diff-filter=ACMR', '-z', base, head, '--', prove.cartella]).split('\0').filter(Boolean);
  return { prove: tutti.filter((f) => prove.tipo(f)), moduli: tutti.filter((f) => !prove.tipo(f)) };
}

/** La copia senza il lavoro: la base coi file `daPunta` com'erano sulla punta. */
function copiaSenza(root, base, head, daPunta, moduli) {
  const copia = apriCopia(root, base, { moduli });
  for (const f of daPunta) {
    const dest = join(copia.dir, f);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, execFileSync('git', ['show', `${head}:${f}`], { cwd: root, maxBuffer: 1 << 28 }));
  }
  return copia;
}

/**
 * La cartella di dipendenze che node userebbe per `m` (relativo a `root`), cercata risalendo da dove starebbe: un worktree
 * locale o la copia del controllo di fine lavoro le hanno nella cartella sopra (#2505.15). '' se non c'è.
 */
export function cartellaDelleDipendenze(root, m) {
  const nome = basename(m);
  for (let d = resolve(root, dirname(m)); ; d = dirname(d)) {
    if (existsSync(join(d, nome))) return join(d, nome);
    if (dirname(d) === d) return '';
  }
}

/** Una copia staccata di `sha` con le dipendenze collegate e i file generati che git ignora. { dir, chiudi } */
export function apriCopia(root, sha, { moduli = ['node_modules'] } = {}) {
  // Forma lunga: la temporanea di Windows può essere quella corta 8.3 (RUNNER~1), e lì Playwright non trova i casi.
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'filo-prova-nuovi-')));
  const dir = join(base, 'albero');
  mkdirSync(join(base, 'ganci'));
  git(root, ['-c', `core.hooksPath=${join(base, 'ganci')}`, 'worktree', 'add', '-q', '--detach', dir, sha]);
  for (const m of moduli) {
    const trovata = cartellaDelleDipendenze(root, m);
    if (trovata) symlinkSync(trovata, join(dir, m), 'junction');
  }
  // Le chiavi predefinite e gli altri generati ignorati servono all'app quanto i sorgenti.
  for (const f of git(root, ['ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--', 'src']).split('\0').filter(Boolean)) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    copyFileSync(resolve(root, f), join(dir, f));
  }
  const chiudi = () => {
    try { git(root, ['worktree', 'remove', '--force', dir]); } catch (_) { /* la cartella si toglie sotto */ }
    try { rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (_) { /* resta nella temporanea */ }
  };
  return { dir, base, chiudi };
}

/** Le righe TAP di `node --test`: titolo → verde/rosso; i casi saltati non contano. PURA. */
export function esitiDaTap(tap) {
  const esiti = new Map();
  for (const riga of String(tap || '').split(/\r?\n/)) {
    const m = /^\s*(not )?ok \d+ - (.*?)(\s+#\s*(SKIP|TODO)\b.*)?$/.exec(riga);
    if (!m || m[3]) continue;
    const titolo = m[2].replace(/\\#/g, '#').trim();
    // Un titolo ripetuto (due describe) è rosso se lo è una delle sue occorrenze.
    esiti.set(titolo, esiti.get(titolo) === 'rosso' ? 'rosso' : (m[1] ? 'rosso' : 'verde'));
  }
  return esiti;
}

/** Il rapporto JSON di Playwright: titolo → verde/rosso (rosso se l'ultimo tentativo non è passato). PURA. */
export function esitiDaPlaywright(rapporto) {
  const esiti = new Map();
  const visita = (suite) => {
    for (const s of (suite && suite.specs) || []) {
      const ok = (s.tests || []).every((t) => ['expected', 'skipped', 'flaky'].includes(t.status));
      const saltato = (s.tests || []).every((t) => t.status === 'skipped');
      if (!saltato) esiti.set(s.title, esiti.get(s.title) === 'rosso' ? 'rosso' : (ok ? 'verde' : 'rosso'));
    }
    for (const c of (suite && suite.suites) || []) visita(c);
  };
  for (const s of (rapporto && rapporto.suites) || []) visita(s);
  return esiti;
}

/** Un file di prova in una copia: { esiti: Map, partito: bool, errore? }. `partito` falso = il file non arriva ai casi. */
export function corriFile(dir, voce, { lancia = spawnSync, prepara = preparaLancioElectron, env = process.env, cwdRel = '' } = {}) {
  const cwd = cwdRel ? join(dir, cwdRel) : dir;
  const rel = cwdRel ? voce.file.slice(cwdRel.length + 1) : voce.file;
  const { NODE_TEST_CONTEXT: _figlio, ...resto } = env;
  // La bash di Git solo agli unit: agli spec cambierebbe il PATH dell'app, e con lui la shell che il suo terminale trova.
  // La rete chiusa viene da questa copia degli strumenti: il codice vecchio in prova può non averla. In uno spec la chiude
  // l'app da sé (src/main/test-servizi-chiusi.js).
  const pulito = voce.tipo === 'unit' ? conReteChiusa(conBashDiGit(senzaFirma(resto))) : senzaFirma(resto);
  if (voce.tipo === 'unit') {
    // Dall'albero e non da questo processo: app e server vogliono due Node diversi. Gli spec lo scelgono nella config.
    const n = nodeDelProgetto(dir, { env: pulito });
    const r = lancia(n.bin, ['--test', '--test-reporter=tap', rel], { cwd, env: n.cambia ? ambienteColNode(n.bin, pulito) : pulito, encoding: 'utf8', timeout: TETTO_FILE_MS, maxBuffer: 1 << 26 });
    if (r.error && r.error.code === 'ETIMEDOUT') return { esiti: new Map(), partito: false, errore: 'oltre il tetto di tempo' };
    if (r.error) return { esiti: new Map(), partito: false, errore: `node non parte (${r.error.code || r.error.message})` };
    return { esiti: esitiDaTap(r.stdout), partito: true };
  }
  const rapporto = join(dirname(dir), `rapporto-${Math.random().toString(36).slice(2)}.json`);
  // Le dipendenze della copia sono un collegamento: se CLI e spec lo risolvono in due percorsi (la junction su Windows)
  // caricano due Playwright, e i casi non si trovano. Coi collegamenti tenuti il percorso è uno solo ovunque.
  const cli = join(cwd, 'node_modules', '@playwright', 'test', 'cli.js');
  const diretto = existsSync(cli);
  const argomenti = ['test', rel, '--retries=0', '--reporter=json'];
  const l = diretto
    ? prepara(process.execPath, ['--preserve-symlinks', '--preserve-symlinks-main', cli, ...argomenti], { env: pulito })
    : prepara('npx', ['playwright', ...argomenti], { env: pulito });
  if (!l.ok) return { esiti: new Map(), partito: false, errore: l.motivo };
  const r = lancia(l.cmd, l.args, { cwd, env: { ...senzaFirma(l.env || pulito), PLAYWRIGHT_JSON_OUTPUT_FILE: rapporto }, encoding: 'utf8', timeout: TETTO_FILE_MS, maxBuffer: 1 << 26, shell: !diretto && process.platform === 'win32' });
  if (r.error && r.error.code === 'ETIMEDOUT') return { esiti: new Map(), partito: false, errore: 'oltre il tetto di tempo' };
  let json = null;
  try { json = JSON.parse(readFileSync(rapporto, 'utf8')); } catch (_) { /* senza rapporto lo spec non è partito */ }
  // Playwright scrive il rapporto anche quando lo spec non si carica: senza, è il lancio che non è partito, e un
  // «rosso senza il lavoro» sembrerebbe l'esito atteso.
  if (!json) return { esiti: new Map(), partito: false, errore: `playwright non ha scritto il rapporto${r.error ? ` (${r.error.code || r.error.message})` : ''}: ${String(r.stderr || r.stdout || '').trim().split('\n').slice(-1)[0].slice(0, 160)}` };
  return { esiti: esitiDaPlaywright(json), partito: true };
}

/**
 * Un caso, dai due giri. Senza il lavoro un caso che non si trova (il file non parte, o il caso non c'è) è rosso:
 * manca proprio quello che il lavoro porta. Con il lavoro, un caso che non si trova è «non trovato». PURA.
 */
export function esitoDelCaso(titolo, senza, con) {
  const s = senza.esiti.get(titolo) || (senza.errore ? 'errore' : 'rosso');
  const c = con.esiti.get(titolo) || (con.errore ? 'errore' : 'non trovato');
  return { senza: s, con: c };
}

/**
 * Un caso verde senza il lavoro ma coi moduli di prova del ramo, riprovato coi moduli di main (`stretto`): se lì è rosso
 * il lavoro sta nei moduli, e il caso vale rosso; se no resta verde, con l'esito stretto accanto. PURA.
 */
export function esitoCoiModuli(caso, stretto) {
  if (caso.senza !== 'verde') return caso;
  return stretto === 'rosso' ? { ...caso, senza: 'rosso', coiModuliDelRamo: 'verde' } : { ...caso, coiModuliDiMain: stretto };
}

/**
 * La prova di un repo: { base, punta, casi: [{ file, caso, senza, con, coiModuliDelRamo?, coiModuliDiMain? }], moduli,
 * verdiSenza, nonVerdiCon }. `prove`: le regole del repo; `moduli`: le cartelle di dipendenze da collegare; `cwdRel`: dove
 * si lanciano le prove (la cartella delle functions nel server); `env`: l'ambiente delle prove. `corri` è iniettabile.
 * Senza il lavoro le prove sono quelle della punta, e anche i moduli di prova: un nuovo spec trova gli aiutanti che usa.
 * Un caso verde lì si riprova coi moduli di main, perché il lavoro può stare proprio in un modulo (#2946).
 * `memoria` (memoriaDeiGiri): i giri già fatti non si rifanno; `contesto`: vedi chiaviDeiGiri. `scaduto()` vero: non parte
 * un altro giro, e i file rimasti indietro escono in `nonProvati` (#4550).
 */
export function provaTestNuovi({ root, base, head, prove = PROVE_APP, moduli = ['node_modules'], cwdRel = '', env = process.env, corri = corriFile, log = () => {}, memoria = null, contesto = '', scaduto = () => false } = {}) {
  const voci = testNuoviDelRamo(root, base, head, { prove });
  const file = voci.length ? fileDiProvaDelRamo(root, base, head, { prove }) : { prove: [], moduli: [] };
  const casi = [];
  const nonProvati = [];
  if (voci.length) {
    const chiave = memoria ? chiaviDeiGiri(root, base, head, { moduli: file.moduli, contesto }) : null;
    const apri = {
      senza: () => copiaSenza(root, base, head, [...file.prove, ...file.moduli], moduli),
      con: () => apriCopia(root, head, { moduli }),
      stretto: () => copiaSenza(root, base, head, file.prove, moduli),
    };
    const copie = {};
    // Un giro dalla memoria o corso adesso; null se il tempo è finito prima.
    const fai = (v, giro) => {
      const k = chiave && chiave(v.file, giro);
      const fatto = k && memoria.leggi(v.file, giro, k);
      if (fatto) return fatto;
      if (scaduto()) return null;
      log(`${v.file}: ${v.casi.length} ${v.casi.length === 1 ? 'caso' : 'casi'}, ${NOME_GIRO[giro]}`);
      copie[giro] = copie[giro] || apri[giro]();
      const r = corri(copie[giro].dir, v, { cwdRel, env });
      if (k) memoria.segna(v.file, giro, k, r, !r.errore && (giro !== 'con' || v.casi.every((t) => r.esiti.get(t) === 'verde')));
      return r;
    };
    try {
      for (const v of voci) {
        const s = fai(v, 'senza');
        const c = s && fai(v, 'con');
        let questi = c && v.casi.map((t) => ({ file: v.file, caso: t, ...esitoDelCaso(t, s, c) }));
        if (questi && file.moduli.length && questi.some((x) => x.senza === 'verde')) {
          const st = fai(v, 'stretto');
          questi = st && questi.map((x) => esitoCoiModuli(x, esitoDelCaso(x.caso, st, c).senza));
        }
        if (questi) casi.push(...questi); else nonProvati.push(v.file);
      }
    } finally { for (const c of Object.values(copie)) c.chiudi(); }
  }
  return {
    versione: VERSIONE, base, punta: head, casi, moduli: file.moduli, ...(nonProvati.length ? { nonProvati } : {}),
    verdiSenza: casi.filter((c) => c.senza === 'verde').length,
    nonVerdiCon: casi.filter((c) => c.con !== 'verde').length,
  };
}

/** L'esito in righe da leggere: un caso verde anche senza il lavoro esce segnalato. PURA. */
export function testoDellaProva(p, etichetta = '') {
  const testa = etichetta ? `${etichetta}: ` : '';
  if (!p || !Array.isArray(p.casi)) return `${testa}prova dei test nuovi non fatta`;
  const indietro = Array.isArray(p.nonProvati) && p.nonProvati.length ? `File non provati (${p.nonProvati.length}), finito il tempo: ${p.nonProvati.join(', ')}` : '';
  if (!p.casi.length) return `${testa}${indietro || 'nessun caso di prova nuovo o cambiato nel ramo'}`;
  const righe = p.casi.map((c) => {
    const s = globalThis.SN_CONSEGNA.casoSegnalato(c);
    const segno = s ? `  ${s.toUpperCase()}` : '';
    return `- ${c.file} › ${c.caso}: senza ${c.senza}${notaDeiModuli(c)}, con ${c.con}${segno}`;
  });
  const conto = `${p.casi.length} casi, ${p.verdiSenza} verdi anche senza il lavoro, ${p.nonVerdiCon} non verdi col lavoro`;
  const riprovati = p.casi.some((c) => c.coiModuliDelRamo || c.coiModuliDiMain) && Array.isArray(p.moduli) && p.moduli.length;
  const moduli = riprovati ? `\nModuli di prova cambiati dal ramo, contati come lavoro dove il caso era verde senza: ${p.moduli.join(', ')}` : '';
  return `${testa}${conto}${moduli}\n${righe.join('\n')}${indietro ? `\n${indietro}` : ''}`;
}

/** Il secondo esito di un caso riprovato coi moduli di prova di main, fra parentesi; '' se non riprovato. PURA. */
export function notaDeiModuli(c) {
  if (c && c.coiModuliDelRamo) return ` coi moduli di prova di main (${c.coiModuliDelRamo} con quelli del ramo)`;
  if (c && c.coiModuliDiMain) return c.coiModuliDiMain === 'verde' ? ' anche coi moduli di prova di main' : ` (coi moduli di prova di main: ${c.coiModuliDiMain})`;
  return '';
}

export { PROVE_APP, PROVE_SERVER };
