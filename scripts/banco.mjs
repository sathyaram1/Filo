// banco.mjs: il banco delle prestazioni (#3182). Corre gli scenari di tests/banco/scenari.json su un Filo vero e scrive i
// numeri con la loro fascia di rumore in tests/.banco/<commit>.json; con --contro alterna due alberi e dice il passo.
// Uso e regole: patterns/il-banco-misura-un-passo-senza-compromessi.md; logica: scripts/lib/banco.mjs.

import { spawn, execFileSync } from './lib/lanci-nascosti.cjs';
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync, symlinkSync, mkdtempSync, statSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { testoEsito, righeRegistro, confronta, regolaDelPasso, scenariSpaiati, testoConfronto } from './lib/banco.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const CARTELLA_ESITI = join(ROOT, 'tests', '.banco');
/** Il tetto della corsa intera, in minuti: oltre, ogni scenario tiene il minimo di ripetizioni. */
export const TETTO_MINUTI = 60;

const USO = `Uso: npm run banco -- [scenario …] [--commit <rev> | --app <cartella>] [--contro <rev | cartella>]
       [--ripetizioni min,max] [--uscita <file.json>] [--tetto-minuti N] [--registro] [--parte i/n]`;

/** Le opzioni. PURA. */
export function leggiArgomenti(argv) {
  const out = { scenari: [], ripetizioni: '', commit: '', app: '', contro: '', uscita: '', tettoMinuti: TETTO_MINUTI, registro: false, parte: '' };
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
      else if (x === '--contro') { out.contro = valore(i, x); i += 1; }
      else if (x === '--uscita') { out.uscita = resolve(valore(i, x)); i += 1; }
      else if (x === '--tetto-minuti') {
        const n = Number(valore(i, x)); i += 1;
        if (!(n > 0)) throw new Error('--tetto-minuti vuole un numero sopra zero');
        out.tettoMinuti = n;
      } else if (x === '--parte') {
        out.parte = valore(i, x); i += 1;
        const m = /^(\d+)\/(\d+)$/.exec(out.parte);
        if (!m || !(+m[1] >= 1 && +m[1] <= +m[2])) throw new Error('--parte vuole «i/n», con i da 1 a n');
      } else if (x.startsWith('--')) throw new Error(`Opzione non capita: ${x}`);
      else out.scenari.push(x);
    }
  } catch (e) { return { errore: `${e.message}\n${USO}` }; }
  if (out.commit && out.app) return { errore: `--commit e --app insieme: o l'uno o l'altro.\n${USO}` };
  if (out.contro && out.registro) return { errore: `--registro scrive lo storico di un commit solo: non va con --contro.\n${USO}` };
  return out;
}

const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

/**
 * Il commit dell'albero corso, con «-modificato-<impronta delle modifiche>» se ha modifiche non salvate: due prove
 * diverse sullo stesso commit tengono ognuna il suo esito, la stessa prova rifatta lo rinnova.
 */
export function nomeDellEsito(sha, modificato, impronta = '') {
  return `${sha || 'senza-commit'}${modificato ? `-modificato${impronta ? `-${impronta}` : ''}` : ''}`;
}

function commitDi(cartella) {
  try {
    const sha = git(cartella, ['rev-parse', 'HEAD']);
    const modificato = git(cartella, ['status', '--porcelain', '--untracked-files=no']).length > 0;
    const impronta = modificato
      ? createHash('sha1').update(execFileSync('git', ['diff', 'HEAD'], { cwd: cartella, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 * 1024 * 1024 })).digest('hex').slice(0, 10)
      : '';
    return { sha, modificato, impronta };
  } catch (_) { return { sha: '', modificato: false, impronta: '' }; }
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

const eCartella = (p) => { try { return statSync(p).isDirectory(); } catch (_) { return false; } };

function corri(opt, app, contro, uscitaGrezza) {
  const cli = join(ROOT, 'node_modules', '@playwright', 'test', 'cli.js');
  const env = {
    ...process.env,
    BANCO_APP: app,
    BANCO_CONTRO: contro || '',
    BANCO_USCITA: uscitaGrezza,
    BANCO_SCENARI: opt.scenari.join(','),
    BANCO_RIPETIZIONI: opt.ripetizioni,
    BANCO_PARTE: opt.parte,
    BANCO_TETTO_MS: String(Math.round(opt.tettoMinuti * 60_000)),
  };
  return new Promise((ok) => {
    const p = spawn(process.execPath, [cli, 'test', '-c', join(ROOT, 'tests', 'banco', 'playwright.config.mjs')], { cwd: ROOT, env, stdio: 'inherit' });
    p.on('exit', (code) => ok(code ?? 1));
  });
}

// Un conteggio esatto che cambia fra due ripetizioni è un difetto dello scenario (o di Filo) da correggere: i numeri
// restano scritti, ma la corsa esce rossa, e in GitHub lo dice anche come errore sulla corsa. Dice se ce ne sono.
function avvisaInstabili(esito) {
  const instabili = Object.entries(esito.scenari).filter(([, s]) => s.instabili?.length);
  if (instabili.length && process.env.GITHUB_ACTIONS === 'true') {
    console.log(`::error::Banco: scenari non deterministici ${instabili.map(([n, s]) => `${n} (${s.instabili.join(', ')})`).join('; ')}`);
  }
  return instabili.length > 0;
}

async function main() {
  const opt = leggiArgomenti(process.argv.slice(2));
  if (opt.errore) { console.error(opt.errore); return 2; }
  const temporanei = [];
  try {
    let app = opt.app || ROOT;
    let contro = '';
    try {
      if (opt.commit) { const a = alberoDel(opt.commit); temporanei.push(a); app = a.cartella; }
      if (opt.contro) {
        if (eCartella(opt.contro)) contro = resolve(opt.contro);
        else {
          // Alla pari anche per cartella: su Windows lo stesso commit partiva 190 ms dopo da qui che da un worktree nuovo.
          const { sha, modificato } = commitDi(app);
          if (!opt.commit && !opt.app && sha && !modificato) { const b = alberoDel(sha); temporanei.push(b); app = b.cartella; }
          const a = alberoDel(opt.contro); temporanei.push(a); contro = a.cartella;
        }
      }
    } catch (e) {
      console.error(`Un commit chiesto non si apre in un worktree: ${String(e.stderr || e.message).trim().split('\n')[0]}`);
      return 2;
    }
    for (const c of [app, contro].filter(Boolean)) {
      if (!existsSync(join(c, 'src', 'main', 'misure.js'))) {
        console.error(`${c} non ha i contatori del banco (src/main/misure.js, arrivati con #3182): quel commit non si misura.`);
        return 2;
      }
    }
    mkdirSync(CARTELLA_ESITI, { recursive: true });
    const grezzo = join(CARTELLA_ESITI, `.corsa-${process.pid}.json`);
    const inizio = Date.now();
    // Commit e modifiche si leggono prima della corsa: sono quelli corsi, anche se intanto l'albero cambia.
    const alberi = new Map([app, contro].filter(Boolean).map((c) => [c, commitDi(c)]));
    const codice = await corri(opt, app, contro, grezzo);
    if (!existsSync(grezzo)) {
      console.error(`La corsa del banco non ha scritto niente (uscita ${codice}): l'errore è qui sopra.`);
      return 1;
    }
    const corsa = JSON.parse(readFileSync(grezzo, 'utf8'));
    rmSync(grezzo, { force: true });
    const comune = { v: corsa.v, piattaforma: corsa.piattaforma, profilo: corsa.profilo, durataMs: Date.now() - inizio };
    const esitoDi = (nome, cartella) => {
      const { sha, modificato, impronta } = alberi.get(cartella);
      return { ...comune, commit: sha || null, modificato, ...(impronta ? { impronta } : {}), ...corsa.esiti[nome] };
    };
    const base = esitoDi('base', app);
    const file = opt.uscita || join(CARTELLA_ESITI, `${nomeDellEsito(base.commit, base.modificato, base.impronta)}.json`);
    writeFileSync(file, JSON.stringify(base, null, 2));
    console.log(`\n${testoEsito(base)}\n\nEsito in ${file}`);
    if (opt.registro) for (const r of righeRegistro(base)) console.log(r);
    const instabili = avvisaInstabili(base);
    const guasti = Object.entries(base.guasti || {});
    if (guasti.length) console.error(`\nScenari rotti, senza numeri: ${guasti.map(([n, e]) => `${n} (${e})`).join('; ')}`);
    if (!contro) return guasti.length || instabili ? 1 : codice;

    const altro = esitoDi('contro', contro);
    const fileContro = file.replace(/\.json$/, '.contro.json');
    writeFileSync(fileContro, JSON.stringify(altro, null, 2));
    const righe = confronta(altro, base);
    const etichetta = (e, chiesto) => `${chiesto} (${String(e.commit || '').slice(0, 10)}${e.modificato ? ', modificato' : ''})`;
    console.log(`\nEsito di ${opt.contro} in ${fileContro}\n\n${testoConfronto(righe, {
      etichettaA: etichetta(altro, opt.contro), etichettaB: etichetta(base, opt.commit || opt.app || 'questo albero'),
      spaiati: scenariSpaiati(altro, base),
    })}`);
    return guasti.length ? 2 : regolaDelPasso(righe).uscita;
  } finally {
    for (const t of temporanei) t.togli();
  }
}

const eseguitoDirettamente = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (eseguitoDirettamente) process.exit(await main());
