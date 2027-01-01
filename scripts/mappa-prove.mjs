// mappa-prove.mjs: gli spec per le righe che il ramo cambia, dalla mappa prova → file che la suite di main rifà a ogni
// corsa (#2502). Senza Electron, in pochi secondi; la mappa si legge dal registro della corsa con gh. Uso e formato:
// `node scripts/mappa-prove.mjs --aiuto`. La scelta è quella di finish:check: sceltaConLaMappa in lib/spec-che-usano.mjs.

import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SI_LANCIA, SOGLIA_TROPPE, costruisciMappa, durateDaRapporto, mancanzeDellaMappa, righeDellaMappa, unisciRegistrazioni } from './lib/mappaProve.mjs';
import { git, leggiMappa, testoIgnoti, testoMancanza } from './lib/mappaDelRamo.mjs';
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
  node scripts/mappa-prove.mjs costruisci --registrazioni <cartella> [--rapporto <json>] [--commit <sha>] [--corsa <url>] [--parti <quante>] [--out <file>]`;

/** Le opzioni. PURA. */
export function leggiArgomenti(argv) {
  const a = Array.isArray(argv) ? argv.map(String) : [];
  const out = { comando: 'scegli', file: [], json: false };
  const conValore = new Set(['--base', '--diff', '--mappa', '--corsa', '--registrazioni', '--rapporto', '--commit', '--parti', '--out']);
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

// Zero vuol dire che la suite non l'ha misurato: un trattino, non «0 s».
const secondi = (ms) => (ms >= 90_000 ? `${Math.round(ms / 60_000)} min` : ms > 0 ? `${Math.max(1, Math.round(ms / 1000))} s` : '–');
const LIVELLI = [
  ['funzione', () => 'Passano dalle funzioni cambiate'],
  ['nome', () => 'Nominano un file o una voce cambiata, e ci passano'],
  ['regola', () => 'Scelti per area, nome o uso dove la mappa non sa, o fissi per i file cambiati'],
  ['area', () => `Altri che usano o nominano un file con più di ${SOGLIA_AREA} spec`],
  ['larga', (n) => `Passano da funzioni che eseguono più di ${SOGLIA_TROPPE} dei ${n} spec registrati, o che leggono intera una tabella cambiata`],
  ['file', () => 'Caricano soltanto i file cambiati'],
];

/** Il testo per chi lavora. PURA. */
function testoScelta({ prove, senzaProve, ignoti, mappa, fonte, nota = '', soloCommenti = [] }) {
  const quando = mappa.creata ? `, ${String(mappa.creata).slice(0, 10)}` : '';
  const righe = [`Mappa prova → file: ${fonte}, commit ${String(mappa.commit || '?').slice(0, 10)}${quando}, ${mappa.prove.length} spec registrati.`];
  for (const m of mappa.mancanze || []) righe.push(`▸ ${testoMancanza(m)}`);
  if (ignoti) righe.push(`▸ ${testoIgnoti({ ignoti, mappa })}`);
  if (nota) righe.push(`▸ ${nota}`);
  if (soloCommenti.length) righe.push(`▸ Cambiano solo nei commenti, e non scelgono spec: ${soloCommenti.join(', ')}.`);
  const tempo = (xs) => {
    const mai = xs.filter((p) => !p.ms).length;
    const noto = xs.reduce((s, p) => s + (p.ms || 0), 0);
    return noto ? `circa ${secondi(noto)}${mai ? `, più ${mai} mai misurati` : ''}` : 'tempo mai misurato';
  };
  const gruppi = (siLanciano) => {
    for (const [l, titolo] of LIVELLI.filter(([x]) => SI_LANCIA.has(x) === siLanciano)) {
      const xs = prove.filter((p) => p.livello === l);
      if (xs.length) righe.push('', `${titolo(mappa.prove.length)} (${xs.length}, ${tempo(xs)}):`);
      for (const p of xs) righe.push(`  ${p.spec.padEnd(58)} ${secondi(p.ms).padStart(6)}   ${p.file.slice(0, 3).join(', ')}${p.file.length > 3 ? ` e altri ${p.file.length - 3}` : ''}`);
    }
  };
  const lancia = prove.filter((p) => SI_LANCIA.has(p.livello));
  const resto = prove.length - lancia.length;
  gruppi(true);
  righe.push('', lancia.length
    ? `Fin qui li lancia finish:check: ${lancia.length} spec, ${tempo(lancia)} in fila.${resto ? ` Gli altri ${resto} li corre la suite su main.` : ''}`
    : `Nessuno spec è legato a queste righe${resto ? `: i ${resto} qui sotto li corre la suite su main` : ''}.`);
  gruppi(false);
  if (senzaProve.length) righe.push('', `Nessuna prova li carica, che la mappa sappia, e nessuna ne porta il nome: ${senzaProve.join(', ')}`);
  return righe.join('\n');
}

function principale() {
  absolutizeOutput(ROOT);
  const opt = leggiArgomenti(process.argv.slice(2));
  const fermati = (codice, perche) => { console.error(`mappa-prove: ${perche}`); process.exit(codice); };
  if (opt.errore) fermati(2, opt.errore);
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
    // Una mappa vuota diventerebbe l'ultima, e nasconderebbe quella buona della corsa prima.
    if (!mappa.prove.length) fermati(1, `nessuna prova registrata in ${opt.registrazioni}, non pubblico una mappa vuota`);
    mappa.creata = new Date().toISOString();
    const arrivate = jsonDi(opt.registrazioni).map((f) => Number(f.match(/copertura-parte-(\d+)\.json$/)?.[1])).filter(Boolean);
    mappa.mancanze = mancanzeDellaMappa(mappa, { attese: Number(opt.parti) || 0, arrivate });
    if (opt.out) writeFileSync(opt.out, JSON.stringify(mappa));
    const righe = righeDellaMappa(mappa);
    for (const r of righe) console.log(r);
    console.error(`mappa-prove costruisci: ${mappa.prove.length} spec, ${Object.keys(mappa.file).length} file, ${mappa.insiemi.length} insiemi, ${righe.length} righe; registrazioni senza prova ${mappa.senzaProva}, illeggibili ${rotte}${mappa.mancanze.map((m) => `; ${m}`).join('')}`);
    return;
  }
  const letta = leggiMappa({ file: opt.mappa || process.env.FILO_MAPPA_PROVE || '', corsa: opt.corsa || '', root: ROOT });
  if (letta.errore) fermati(3, letta.errore);
  const { mappa, fonte } = letta;
  let scelta;
  if (opt.diff || opt.file.length) {
    const { file: interi, errore } = fileDelProgetto(opt.file, mappa);
    if (errore) fermati(2, errore);
    let diff = '';
    if (opt.diff) { try { diff = readFileSync(opt.diff === '-' ? 0 : opt.diff, 'utf8'); } catch (e) { fermati(2, `non leggo ${opt.diff}: ${e.message}`); } }
    scelta = sceltaConLaMappa({ mappa, diff, primaDi: (opt.diff && opt.base) || '', interi, root: ROOT });
  } else {
    const base = opt.base || 'origin/main';
    const mb = git(['merge-base', base, 'HEAD'], ROOT);
    if (!mb.ok) fermati(2, `non trovo la base del ramo con ${base}: ${mb.errore}`);
    const changed = git(['diff', '--name-only', mb.out.trim()], ROOT).out.split('\n').filter(Boolean);
    scelta = specDellaScelta({ changed, base, root: ROOT, mappa });
  }
  const { prove, senzaProve, ignoti, nota, soloCommenti = [] } = scelta;
  if (opt.json) console.log(JSON.stringify({ fonte, commit: mappa.commit, prove, senzaProve, ignoti, nota, soloCommenti }, null, 2));
  else console.log(testoScelta({ prove, senzaProve, ignoti, nota, soloCommenti, mappa, fonte }));
}

const eseguitoDirettamente = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (eseguitoDirettamente) principale();
