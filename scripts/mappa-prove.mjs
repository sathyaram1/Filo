// mappa-prove.mjs: gli spec per le righe che il ramo cambia, dalla mappa prova → file che la suite di main rifà a ogni
// corsa (#2502). Senza Electron, in pochi secondi; la mappa si legge dal registro della corsa con gh. Uso e formato:
// `node scripts/mappa-prove.mjs --aiuto`. La scelta è quella di finish:check: sceltaConLaMappa in lib/spec-che-usano.mjs.

import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SI_LANCIA, SOGLIA_TROPPE, costruisciMappa, durateDaRapporto, righeDellaMappa, unisciRegistrazioni } from './lib/mappaProve.mjs';
import { git, leggiMappa, testoIgnoti } from './lib/mappaDelRamo.mjs';
import { SOGLIA_AREA, sceltaConLaMappa, specDellaScelta } from './lib/spec-che-usano.mjs';
import { absolutizeOutput, repoDelLavoro } from './lib/tools-pin.mjs';

// Dalla copia degli strumenti il ramo da guardare è quello del lavoro, non la copia.
const ROOT = repoDelLavoro();

const AIUTO = `Uso:
  node scripts/mappa-prove.mjs [--base <rif>] [--diff <file>] [--mappa <file>] [--corsa <id>] [--json] [file…]
      Gli spec per le righe cambiate, dal più specifico al più largo, col tempo previsto, e quali lancia finish:check.
      Senza file: il ramo contro --base (origin/main). Con dei file: quei file interi. --diff: un \`git diff -U0\`
      già fatto, con --base sul suo lato di prima. La mappa è quella dell'ultima corsa della suite su main
      (--corsa per un'altra, --mappa per un file).
  node scripts/mappa-prove.mjs unisci --registrazioni <cartella> --out <file>
  node scripts/mappa-prove.mjs costruisci --registrazioni <cartella> [--rapporto <json>] [--commit <sha>] [--corsa <url>] [--out <file>]`;

/** Le opzioni. PURA. */
export function leggiArgomenti(argv) {
  const a = Array.isArray(argv) ? argv.map(String) : [];
  const out = { comando: 'scegli', file: [], json: false };
  const conValore = new Set(['--base', '--diff', '--mappa', '--corsa', '--registrazioni', '--rapporto', '--commit', '--out']);
  let i = 0;
  if (a[0] === 'unisci' || a[0] === 'costruisci') { out.comando = a[0]; i = 1; }
  for (; i < a.length; i += 1) {
    if (a[i] === '--json') out.json = true;
    else if (a[i] === '--aiuto' || a[i] === '--help') out.comando = 'aiuto';
    else if (conValore.has(a[i])) {
      if (a[i + 1] === undefined || a[i + 1].startsWith('--')) return { errore: `${a[i]} vuole un valore` };
      out[a[i].slice(2)] = a[i + 1];
      i += 1;
    } else if (a[i].startsWith('--')) return { errore: `Opzione non capita: ${a[i]}\n\n${AIUTO}` };
    else out.file.push(a[i]);
  }
  if ((out.comando === 'unisci' || out.comando === 'costruisci') && !out.registrazioni) return { errore: `${out.comando} vuole --registrazioni <cartella>` };
  return out;
}

/** I file chiesti, in qualunque forma (`./x`, percorso intero), come percorsi del progetto; `errore` se uno non c'è. */
function fileDelProgetto(chiesti, mappa) {
  const file = [];
  const mancano = [];
  for (const chiesto of chiesti) {
    const assoluto = resolve(ROOT, chiesto.replace(/\\/g, '/'));
    const rel = relative(ROOT, assoluto).replace(/\\/g, '/');
    // Uno tolto dal ramo la mappa lo conosce ancora.
    if (mappa.file[rel] || (!/^(?:\.\.\/|[A-Za-z]:)/.test(rel) && existsSync(assoluto) && statSync(assoluto).isFile())) file.push(rel);
    else mancano.push(chiesto);
  }
  return mancano.length ? { errore: `non sono file del progetto in ${ROOT}: ${mancano.join(', ')}` } : { file };
}

/** Tutti i JSON di una cartella, anche nelle sottocartelle (gli esiti delle parti arrivano uno per cartella). */
function jsonDi(cartella) {
  const out = [];
  const giro = (d) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) giro(p);
      else if (n.endsWith('.json')) out.push(p);
    }
  };
  if (existsSync(cartella)) giro(cartella);
  return out;
}

function registrazioniDa(cartella) {
  const regs = [];
  let rotte = 0;
  for (const f of jsonDi(cartella)) {
    try {
      const j = JSON.parse(readFileSync(f, 'utf8'));
      regs.push(...(Array.isArray(j) ? j : [j]));
    } catch (_) { rotte += 1; }
  }
  return { regs, rotte };
}

const SPEC = /^tests\/[^/]+\.spec\.mjs$/;

/**
 * I file cambiati che la mappa non registra (non stanno in src/): uno spec vale per sé, un aiuto delle prove o uno
 * script per gli spec che lo importano o lo lanciano, con la regola di finish:check. PURA.
 */
export function proveDeiFileDiProva(file, sorgenti, tempi = new Map()) {
  const fuori = [...new Set(file)].filter((f) => !f.startsWith('src/'));
  const specDelRamo = fuori.filter((f) => SPEC.test(f));
  const perSpec = new Map();
  const senzaProve = [];
  for (const [f, specs] of specCheUsano(fuori.filter((x) => /^(?:tests|scripts)\/.*\.[cm]?js$/.test(x) && !SPEC.test(x)), sorgenti)) {
    if (!specs.length) senzaProve.push(f);
    for (const s of specs) perSpec.set(s, [...(perSpec.get(s) || []), f]);
  }
  const prove = [...perSpec].map(([s, xs]) => ({ spec: `${s}.spec.mjs`, ms: tempi.get(`${s}.spec.mjs`) || 0, livello: 'usa', peso: xs.length, file: xs }));
  return { specDelRamo, prove: prove.sort((a, b) => b.peso - a.peso || a.ms - b.ms || a.spec.localeCompare(b.spec)), senzaProve };
}

// Zero vuol dire che la suite non l'ha misurato: un trattino, non «0 s».
const secondi = (ms) => (ms >= 90_000 ? `${Math.round(ms / 60_000)} min` : ms > 0 ? `${Math.max(1, Math.round(ms / 1000))} s` : '–');
const LIVELLI = [
  ['funzione', 'passano dalle funzioni cambiate'],
  ['nome', 'nominano un file o una voce cambiata, e ci passano'],
  ['usa', 'usano gli aiuti delle prove o gli script cambiati'],
  ['larga', 'passano da funzioni che quasi tutte le prove eseguono, o che leggono intera una tabella cambiata'],
  ['file', 'caricano solo i file cambiati'],
];

/** Il testo per chi lavora. PURA. */
export function testoScelta({ prove, senzaProve, nuovi, mappa, fonte, nota = '', specDelRamo = [], soloCommenti = [] }) {
  const righe = [];
  const quando = mappa.creata ? `, ${String(mappa.creata).slice(0, 10)}` : '';
  righe.push(`Mappa prova → file: ${fonte}, commit ${String(mappa.commit || '?').slice(0, 10)}${quando}, ${mappa.prove.length} spec registrati.`);
  if (nota) righe.push(`▸ ${nota}`);
  if (soloCommenti.length) righe.push(`▸ Cambiano solo nei commenti, e non scelgono spec: ${soloCommenti.join(', ')}.`);
  if (specDelRamo.length) righe.push('', `Spec cambiati (${specDelRamo.length}): ${specDelRamo.join(', ')}`);
  const tempo = (xs) => {
    const ignoti = xs.filter((p) => !p.ms).length;
    const noto = xs.reduce((s, p) => s + (p.ms || 0), 0);
    return noto ? `circa ${secondi(noto)}${ignoti ? `, più ${ignoti} mai misurati` : ''}` : 'tempo mai misurato';
  };
  for (const [l, titolo] of LIVELLI) {
    const xs = prove.filter((p) => p.livello === l);
    if (!xs.length) continue;
    righe.push('', `Spec che ${titolo} (${xs.length}, ${tempo(xs)}):`);
    for (const p of xs) righe.push(`  ${p.spec.padEnd(58)} ${secondi(p.ms).padStart(6)}   ${p.file.slice(0, 3).join(', ')}${p.file.length > 3 ? ` e altri ${p.file.length - 3}` : ''}`);
  }
  if (!prove.length && !specDelRamo.length) righe.push('', 'Nessuno spec passa dalle righe cambiate.');
  const fuori = [...new Set([...senzaProve, ...nuovi])];
  if (fuori.length) righe.push('', `Nessuna prova li carica (nuovi, o mai toccati dalla suite): ${fuori.join(', ')}`);
  if (prove.length) righe.push('', `In tutto ${prove.length} spec, ${tempo(prove)} in fila. Si lanciano quelli del comportamento cambiato; il resto lo corre la suite su main.`);
  return righe.join('\n');
}

/**
 * Gli spec per un diff o dei file: quelli della mappa (src/) e quelli dei file di prova e degli script. `soloCommenti`:
 * i file del diff che cambiano solo lì, e non ne scelgono, come in finish:check.
 */
export function scegli({ mappa, diff = '', primaDi = '', file = [], soloCommenti = [], root }) {
  const { cambi, nuovi, nota } = cambiDelDiff({ diff, primaDi, file: file.filter((f) => f.startsWith('src/')), commitMappa: mappa.commit, root });
  for (const f of soloCommenti) cambi.delete(f);
  const tracciati = git(['ls-files', 'tests/*.spec.mjs'], root).out.split('\n').filter(Boolean);
  const daMappa = proveDelCambio(mappa, cambi, { sorgente: sorgenteDellaMappa(mappa, root), omonime: omonimeFra(tracciati) });
  const { file: blocchi, nuovi: aggiunti, tolti } = blocchiDelDiff(diff);
  const altri = [...file, ...blocchi.keys(), ...aggiunti].filter((f) => !f.startsWith('src/') && !soloCommenti.includes(f) && !(SPEC.test(f) && tolti.includes(f)));
  const { specDelRamo, prove: usano, senzaProve } = proveDeiFileDiProva(altri, altri.length ? leggiSorgenti(root) : new Map(), new Map(mappa.prove.map((p) => [p.spec, p.ms])));
  // Uno spec che la mappa già nomina fra i più specifici non torna una seconda volta; uno che caricava e basta sale.
  const stretti = new Set(daMappa.prove.filter((p) => SI_LANCIA.has(p.livello)).map((p) => p.spec));
  const daUso = usano.filter((p) => !stretti.has(p.spec));
  const presi = new Set(daUso.map((p) => p.spec));
  const prove = [...daMappa.prove.filter((p) => stretti.has(p.spec)), ...daUso, ...daMappa.prove.filter((p) => !stretti.has(p.spec) && !presi.has(p.spec))];
  return { prove, senzaProve: [...daMappa.senzaProve, ...senzaProve], nuovi, specDelRamo, soloCommenti, nota };
}

/** I file che dalla base a quelli su disco (anche non salvati nel commit) cambiano solo nei commenti. */
function cambiatiSoloLi(diff, primaDi) {
  const adesso = (f) => { try { return readFileSync(join(ROOT, f), 'utf8'); } catch (_) { return null; } };
  return [...blocchiDelDiff(diff).file.keys()].filter((f) => soloNeiCommenti(git(['show', `${primaDi}:${f}`], ROOT).out, adesso(f), f));
}

function principale() {
  absolutizeOutput(ROOT);
  const opt = leggiArgomenti(process.argv.slice(2));
  if (opt.errore) { console.error(opt.errore); process.exit(2); }
  if (opt.comando === 'aiuto') { console.log(AIUTO); return; }
  if (opt.comando === 'unisci') {
    const { regs, rotte } = registrazioniDa(opt.registrazioni);
    const unite = unisciRegistrazioni(regs, ROOT);
    writeFileSync(opt.out, JSON.stringify(unite));
    console.error(`mappa-prove unisci: ${regs.length} registrazioni (${rotte} illeggibili) in ${unite.length}, in ${opt.out}`);
    return;
  }
  if (opt.comando === 'costruisci') {
    const { regs, rotte } = registrazioniDa(opt.registrazioni);
    let durate = new Map();
    if (opt.rapporto) { try { durate = durateDaRapporto(JSON.parse(readFileSync(opt.rapporto, 'utf8'))); } catch (e) { console.error(`mappa-prove: il rapporto ${opt.rapporto} non si legge (${e.message}), i tempi restano a zero`); } }
    const sorgente = (rel) => { try { return readFileSync(join(ROOT, rel), 'utf8'); } catch (_) { return null; } };
    const mappa = costruisciMappa({ registrazioni: regs, sorgente, root: ROOT, durate, commit: opt.commit || git(['rev-parse', 'HEAD'], ROOT).out.trim(), corsa: opt.corsa || '' });
    mappa.creata = new Date().toISOString();
    if (opt.out) writeFileSync(opt.out, JSON.stringify(mappa));
    const righe = righeDellaMappa(mappa);
    for (const r of righe) console.log(r);
    console.error(`mappa-prove costruisci: ${mappa.prove.length} spec, ${Object.keys(mappa.file).length} file, ${mappa.insiemi.length} insiemi, ${righe.length} righe; registrazioni senza prova ${mappa.senzaProva}, illeggibili ${rotte}`);
    return;
  }
  const letta = leggiMappa({ file: opt.mappa || process.env.FILO_MAPPA_PROVE || '', corsa: opt.corsa || '', root: ROOT });
  if (letta.errore) { console.error(`mappa-prove: ${letta.errore}`); process.exit(3); }
  const { mappa, fonte } = letta;
  let diff = '';
  let primaDi = '';
  let soloCommenti = [];
  if (opt.diff) {
    try { diff = readFileSync(opt.diff === '-' ? 0 : opt.diff, 'utf8'); } catch (e) { console.error(`mappa-prove: non leggo ${opt.diff}: ${e.message}`); process.exit(2); }
    primaDi = opt.base || '';
  } else if (!opt.file.length) {
    const base = opt.base || 'origin/main';
    const mb = git(['merge-base', base, 'HEAD'], ROOT);
    if (!mb.ok) { console.error(`mappa-prove: non trovo la base del ramo con ${base}: ${mb.errore}`); process.exit(2); }
    primaDi = mb.out.trim();
    diff = git(['diff', '-U0', '--no-color', '--no-ext-diff', primaDi], ROOT).out;
    soloCommenti = cambiatiSoloLi(diff, primaDi);
  }
  const scelta = scegli({ mappa, diff, primaDi, file: opt.file, soloCommenti, root: ROOT });
  if (opt.json) { console.log(JSON.stringify({ fonte, commit: mappa.commit, ...scelta }, null, 2)); return; }
  console.log(testoScelta({ ...scelta, mappa, fonte }));
}

const eseguitoDirettamente = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (eseguitoDirettamente) principale();
