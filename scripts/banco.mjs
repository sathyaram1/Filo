// banco.mjs: il banco delle prestazioni (#3182). Corre gli scenari di tests/banco/scenari.json su un Filo vero, due
// passate sullo stesso commit, e scrive i numeri con la loro fascia di rumore in tests/.banco/<commit>.json.
// Uso e regole: patterns/il-banco-misura-un-passo-senza-compromessi.md; logica: scripts/lib/banco.mjs.

import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync, symlinkSync, mkdtempSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { testoEsito, righeRegistro } from './lib/banco.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const CARTELLA_ESITI = join(ROOT, 'tests', '.banco');
/** Il tetto della corsa intera, in minuti: oltre, ogni scenario tiene il minimo di ripetizioni. */
export const TETTO_MINUTI = 60;

const USO = `Uso: npm run banco -- [scenario …] [--ripetizioni min,max] [--commit <rev> | --app <cartella>]
       [--uscita <file.json>] [--tetto-minuti N] [--registro]`;

/** Le opzioni. PURA. */
export function leggiArgomenti(argv) {
  const out = { scenari: [], ripetizioni: '', commit: '', app: '', uscita: '', tettoMinuti: TETTO_MINUTI, registro: false };
  const a = Array.isArray(argv) ? argv.map(String) : [];
  const valore = (i, nome) => {
    if (a[i + 1] === undefined || a[i + 1].startsWith('--')) throw new Error(`${nome} vuole un valore`);
    return a[i + 1];
  };
  try {
    for (let i = 0; i < a.length; i += 1) {
      const x = a[i];
      if (x === '--registro') out.registro = true;
      else if (x === '--ripetizioni') {
        out.ripetizioni = valore(i, x); i += 1;
        if (!/^\d+(,\d+)?$/.test(out.ripetizioni)) throw new Error('--ripetizioni vuole «min» o «min,max», numeri interi');
      } else if (x === '--commit') { out.commit = valore(i, x); i += 1; }
      else if (x === '--app') { out.app = resolve(valore(i, x)); i += 1; }
      else if (x === '--uscita') { out.uscita = resolve(valore(i, x)); i += 1; }
      else if (x === '--tetto-minuti') {
        const n = Number(valore(i, x)); i += 1;
        if (!(n > 0)) throw new Error('--tetto-minuti vuole un numero sopra zero');
        out.tettoMinuti = n;
      } else if (x.startsWith('--')) throw new Error(`Opzione non capita: ${x}`);
      else out.scenari.push(x);
    }
  } catch (e) { return { errore: `${e.message}\n${USO}` }; }
  if (out.commit && out.app) return { errore: `--commit e --app insieme: o l'uno o l'altro.\n${USO}` };
  return out;
}

const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

/** Il commit dell'albero corso, con «-modificato» se ha modifiche non salvate (non è più quel commit). */
export function nomeDellEsito(sha, modificato) {
  return `${sha || 'senza-commit'}${modificato ? '-modificato' : ''}`;
}

function commitDi(cartella) {
  try {
    const sha = git(cartella, ['rev-parse', 'HEAD']);
    const modificato = git(cartella, ['status', '--porcelain', '--untracked-files=no']).length > 0;
    return { sha, modificato };
  } catch (_) { return { sha: '', modificato: false }; }
}

// Un altro commit si corre in un worktree a parte, con le librerie di questo albero: gli scenari e la corsa restano
// quelli di adesso, così i due lati del confronto fanno gli stessi gesti.
function alberoDel(rev) {
  const cartella = mkdtempSync(join(tmpdir(), 'filo-banco-albero-'));
  git(ROOT, ['worktree', 'add', '--detach', cartella, rev]);
  symlinkSync(join(ROOT, 'node_modules'), join(cartella, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  return {
    cartella,
    togli: () => {
      try { git(ROOT, ['worktree', 'remove', '--force', cartella]); } catch (_) { try { rmSync(cartella, { recursive: true, force: true }); } catch (_) {} }
    },
  };
}

function corri(opt, app, uscitaGrezza) {
  const cli = join(ROOT, 'node_modules', '@playwright', 'test', 'cli.js');
  const env = {
    ...process.env,
    BANCO_APP: app,
    BANCO_USCITA: uscitaGrezza,
    BANCO_SCENARI: opt.scenari.join(','),
    BANCO_RIPETIZIONI: opt.ripetizioni,
    BANCO_TETTO_MS: String(Math.round(opt.tettoMinuti * 60_000)),
  };
  return new Promise((ok) => {
    const p = spawn(process.execPath, [cli, 'test', '-c', join(ROOT, 'tests', 'banco', 'playwright.config.mjs')], { cwd: ROOT, env, stdio: 'inherit' });
    p.on('exit', (code) => ok(code ?? 1));
  });
}

async function main() {
  const opt = leggiArgomenti(process.argv.slice(2));
  if (opt.errore) { console.error(opt.errore); process.exit(2); }
  let albero = null;
  if (opt.commit) {
    try { albero = alberoDel(opt.commit); } catch (e) {
      console.error(`Il commit ${opt.commit} non si apre in un worktree: ${String(e.stderr || e.message).trim().split('\n')[0]}`);
      process.exit(2);
    }
  }
  const app = albero ? albero.cartella : (opt.app || ROOT);
  try {
    if (!existsSync(join(app, 'src', 'main', 'misure.js'))) {
      console.error(`${app} non ha i contatori del banco (src/main/misure.js, arrivati con #3182): quel commit non si misura.`);
      return 2;
    }
    const { sha, modificato } = commitDi(app);
    mkdirSync(CARTELLA_ESITI, { recursive: true });
    const grezzo = join(CARTELLA_ESITI, `.corsa-${process.pid}.json`);
    const inizio = Date.now();
    const codice = await corri(opt, app, grezzo);
    if (!existsSync(grezzo)) {
      console.error(`La corsa del banco non ha scritto niente (uscita ${codice}): l'errore è qui sopra.`);
      return 1;
    }
    const esito = { ...JSON.parse(readFileSync(grezzo, 'utf8')), commit: sha || null, modificato, durataMs: Date.now() - inizio };
    rmSync(grezzo, { force: true });
    const file = opt.uscita || join(CARTELLA_ESITI, `${nomeDellEsito(sha, modificato)}.json`);
    writeFileSync(file, JSON.stringify(esito, null, 2));
    console.log(`\n${testoEsito(esito)}\n\nEsito in ${file}`);
    if (opt.registro) for (const r of righeRegistro(esito)) console.log(r);
    const guasti = Object.entries(esito.guasti || {});
    if (guasti.length) {
      console.error(`\nScenari rotti, senza numeri: ${guasti.map(([n, e]) => `${n} (${e})`).join('; ')}`);
      return 1;
    }
    // Un conteggio che cambia fra due ripetizioni è un difetto dello scenario (o di Filo) da correggere, ma i numeri ci
    // sono: la corsa resta verde e lo dice, in GitHub come avviso sulla corsa.
    const instabili = Object.entries(esito.scenari).filter(([, s]) => s.instabili?.length);
    if (instabili.length && process.env.GITHUB_ACTIONS === 'true') {
      console.log(`::warning::Banco: scenari non deterministici ${instabili.map(([n, s]) => `${n} (${s.instabili.join(', ')})`).join('; ')}`);
    }
    return codice;
  } finally {
    albero?.togli();
  }
}

const eseguitoDirettamente = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (eseguitoDirettamente) process.exit(await main());
