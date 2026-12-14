// #746: una prova del giro rossa non diventa verde senza correggere il codice, nemmeno passando per un file di
// supporto o togliendo nella pulizia la riga del caso da correggere. Playwright qui è finto, ma scrive l'esito per caso.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { sorgenteDispatch } from '../helpers/sorgenteDispatch.mjs';
import {
  supportoDelGiro, aiutiFuoriDalGiro, proveCheDipendono, casiDalReport, casiSpenti, testoCasiSpenti, controllaCasiDellaPulizia,
  controllaProveTolte, controllaPulizia, puliziaDelPass, PREFISSO_RIPRISTINO, numeriDelTitolo, casiToltiNonMessi,
  motivoRiparata, esitoRiparazione, proveRiparateNelGiro, testoRiparatePerChiVerifica,
} from '../../scripts/lib/prove-tolte.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const preparaFinto = (cmd, args) => ({ ok: true, cmd, args, env: undefined, nota: '' });

// Un caso è `test('titolo', …)`; dentro, `verifica('k')` legge in un aiuto importato la riga `k: 'stato-k.txt'`, e il
// caso è rosso se quel file dice «rotto». Togliere la riga dall'aiuto, o la verifica dal caso, spegne il controllo.
const FINTO = [
  "import { existsSync, readFileSync, writeFileSync } from 'node:fs';",
  "import { dirname, resolve } from 'node:path';",
  "const f = process.argv.find((a) => /\\.spec\\.mjs$/.test(a));",
  'const visti = new Set();',
  'const aiuti = (file) => [...readFileSync(file, "utf8").matchAll(/from \'(\\.\\.?\\/[^\']+)\'/g)]',
  '  .map((m) => resolve(dirname(file), m[1])).filter((p) => existsSync(p) && !visti.has(p) && visti.add(p))',
  '  .map((p) => `${readFileSync(p, "utf8")}\\n${aiuti(p)}`).join("\\n");',
  'const testo = readFileSync(f, "utf8");',
  'const tutti = aiuti(f);',
  'const rotto = (s) => existsSync(s) && readFileSync(s, "utf8").includes("rotto");',
  'const specs = testo.split(/(?=test\\(\')/).filter((b) => b.startsWith("test(\'")).map((b) => ({',
  '  title: /^test\\(\'([^\']+)\'/.exec(b)[1],',
  '  ok: ![...b.matchAll(/verifica\\(\'(\\w+)\'\\)/g)].map((m) => new RegExp(`^\\\\s*${m[1]}: \'([^\']+)\'`, "m").exec(tutti)?.[1])',
  '    .filter(Boolean).some(rotto),',
  '}));',
  'if (process.env.PLAYWRIGHT_JSON_OUTPUT_FILE) {',
  '  writeFileSync(process.env.PLAYWRIGHT_JSON_OUTPUT_FILE, JSON.stringify({ suites: [{ title: f, specs, suites: [] }], errors: [] }));',
  '}',
  'const rossa = specs.some((s) => !s.ok);',
  'console.log(`${rossa ? "rossa" : "verde"}: ${f}`);',
  'process.exit(rossa ? 1 : 0);',
  '',
].join('\n');

const CARTELLA = 'tests/verifica/746';
const AIUTO = `${CARTELLA}/helpers/banco.mjs`;
const caso = (titolo, ...k) => `test('${titolo}', () => {\n${k.map((x) => `  verifica('${x}');\n`).join('')}});\n`;
const banco = (...k) => `export const banco = {\n${k.map((x) => `  ${x}: 'stato-${x}.txt',\n`).join('')}};\n`;
const prova = (...casi) => `import { banco } from './helpers/banco.mjs';\n${casi.join('')}`;

// `main` e `lavoro`: i file su main e quelli che il ramo ha cambiato prima della critica (senza, il ramo non ha main).
function giro(files, { ramo = 'worker/746', main = null, lavoro = {} } = {}) {
  const dir = cartellaTemporanea('prove-casi-');
  const g = (...a) => execFileSync('git', ['-c', 'core.autocrlf=false', ...a], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const scrivi = (f, t) => { mkdirSync(dirname(resolve(dir, f)), { recursive: true }); writeFileSync(resolve(dir, f), t); };
  g('init', '-q', '-b', ramo);
  g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false');
  scrivi('.gitignore', 'stato/\n.claude/\nbin/\ntests/verifica/_tolte-*/\n');
  scrivi('bin/npx.mjs', FINTO);
  scrivi('bin/npx', `#!/bin/sh\nexec "${process.execPath}" "$(dirname "$0")/npx.mjs" "$@"\n`);
  scrivi('bin/npx.cmd', `@"${process.execPath}" "%~dp0npx.mjs" %*\r\n`);
  chmodSync(resolve(dir, 'bin', 'npx'), 0o755);
  for (const [f, t] of Object.entries(main || {})) scrivi(f, t);
  g('add', '-A'); g('commit', '-qm', main ? 'main' : 'avvio della verifica');
  if (main) {
    g('branch', 'main');
    for (const [f, t] of Object.entries(lavoro)) scrivi(f, t);
    g('add', '-A'); g('commit', '-q', '--allow-empty', '-m', 'lavoro del ramo');
  }
  const avvio = g('rev-parse', 'HEAD');
  for (const [f, t] of Object.entries(files)) scrivi(f, t);
  g('add', '-A'); g('commit', '-qm', 'critica');
  const critica = g('rev-parse', 'HEAD');
  const visti = [];
  const lancia = (cmd, args, opz) => {
    visti.push({ file: args.find((a) => a.endsWith('.spec.mjs')), json: !!opz.env?.PLAYWRIGHT_JSON_OUTPUT_FILE });
    return spawnSync(process.execPath, [resolve(dir, 'bin', 'npx.mjs'), ...args], { cwd: opz.cwd, env: opz.env || process.env, encoding: 'utf8' });
  };
  const commit = (m) => { g('add', '-A'); g('commit', '-qm', m); return g('rev-parse', 'HEAD'); };
  const togli = (f, ...righe) => scrivi(f, readFileSync(resolve(dir, f), 'utf8').split('\n').filter((l) => !righe.some((r) => l.includes(r))).join('\n'));
  return { dir, g, scrivi, avvio, critica, visti, lancia, commit, togli };
}

const nomi = (visti) => visti.map((v) => v.file.split('/').pop());

// ─── Le parti pure ───

test('un file di supporto della cartella del giro non è una prova, e una prova non è supporto', () => {
  assert.deepEqual(supportoDelGiro([
    'tests/verifica/746/helpers/banco.mjs', 'tests/verifica/746/pagina.html', 'tests/verifica/746/giro1-r1-a.spec.mjs',
    'tests/fixtures/electron.mjs', `tests/verifica/${PREFISSO_RIPRISTINO}746-1/helpers/banco.mjs`, 'tests/verifica/x.mjs',
    'tests\\verifica\\746\\dati.json',
  ]), ['tests/verifica/746/helpers/banco.mjs', 'tests/verifica/746/pagina.html', 'tests/verifica/746/dati.json']);
});

test('dipende da un file di supporto la prova che lo nomina, anche passando per un altro aiuto, nella sua cartella', () => {
  const testi = [
    { path: 'tests/verifica/746/giro1-r1-a.spec.mjs', testo: "import { a } from './helpers/a.mjs';" },
    { path: 'tests/verifica/746/helpers/a.mjs', testo: "import dati from './dati.json' with { type: 'json' };" },
    { path: 'tests/verifica/746/giro1-r2-b.spec.mjs', testo: "import { b } from './helpers/mio-dati.json';" },
    { path: 'tests/verifica/746/giro1-r3-c.spec.mjs', testo: "page.goto(fileUrl(join(__dirname, 'dati.json')));" },
    { path: 'tests/verifica/800/giro1-r1-x.spec.mjs', testo: "import dati from './dati.json';" },
  ];
  const r = proveCheDipendono(testi, ['tests/verifica/746/helpers/dati.json']);
  assert.deepEqual(r.prove.sort(), ['tests/verifica/746/giro1-r1-a.spec.mjs', 'tests/verifica/746/giro1-r3-c.spec.mjs']);
  assert.deepEqual(r.via['tests/verifica/746/giro1-r1-a.spec.mjs'], ['tests/verifica/746/helpers/dati.json']);
  assert.deepEqual(proveCheDipendono(testi, ['tests/verifica/746/giro1-r1-a.spec.mjs']), { prove: [], via: {} }, 'una prova non è supporto');
  assert.deepEqual(proveCheDipendono(null, ['tests/verifica/746/helpers/dati.json']), { prove: [], via: {} });
});

test('dal rapporto di Playwright l\'esito di ogni caso, coi describe nel titolo e senza il file', () => {
  const casi = casiDalReport({
    suites: [{
      title: 'verifica/_tolte-746-1/a.spec.mjs',
      specs: [{ title: 'fuori', ok: true }],
      suites: [{ title: 'gruppo', specs: [{ title: 'rosso', ok: false }, { title: 'verde', ok: true }], suites: [] }],
    }],
  });
  assert.deepEqual(casi, { fuori: true, 'gruppo › rosso': false, 'gruppo › verde': true });
  assert.deepEqual(casiDalReport({ suites: [], errors: [{ message: 'non carica' }] }), {}, 'un file che non carica non ha casi');
  for (const storto of [null, {}, { suites: 'x' }, 'testo']) assert.equal(casiDalReport(storto), null);
});

test('sullo stesso codice, la pulizia spegne un caso rosso o toglie l\'ultimo rosso', () => {
  const rossa = (casi) => ({ rossa: Object.values(casi).includes(false), casi });
  assert.deepEqual(casiSpenti(rossa({ b: false, c: false }), rossa({ c: false })), { spenti: [], vuota: false }, 'tolto solo il caso b');
  assert.deepEqual(casiSpenti(rossa({ b: false, c: false }), rossa({ c: true })), { spenti: ['c'], vuota: true });
  assert.deepEqual(casiSpenti(rossa({ b: false, c: false, d: false }), rossa({ c: true, d: false })), { spenti: ['c'], vuota: false });
  assert.deepEqual(casiSpenti(rossa({ b: false, c: false }), rossa({})), { spenti: [], vuota: true }, 'il file non carica più');
  assert.deepEqual(casiSpenti(rossa({ 'gruppo › c': false, d: false }), rossa({ c: true, d: false })), { spenti: ['gruppo › c'], vuota: false },
    'tolte le righe del describe, il caso si ritrova dal suo titolo');
  assert.deepEqual(casiSpenti(rossa({ g: true }), rossa({})), { spenti: [], vuota: false }, 'era tutta verde: niente da tenere rosso');
  assert.deepEqual(casiSpenti({ rossa: true, casi: null }, { rossa: false, casi: null }), { spenti: [], vuota: true }, 'senza i casi decide il file');
  assert.deepEqual(casiSpenti({ rossa: true, casi: null }, { rossa: true, casi: null }), { spenti: [], vuota: false });
  assert.equal(testoCasiSpenti([{ f: 'x', spenti: [], vuota: false }]), '');
  const t = testoCasiSpenti([{ f: `${CARTELLA}/giro1-r3-c.spec.mjs`, spenti: ['caso c'], vuota: false }], { [`${CARTELLA}/giro1-r3-c.spec.mjs`]: [AIUTO] }, 'abcdef1234567890');
  assert.match(t, /giro1-r3-c\.spec\.mjs \(usa helpers\/banco\.mjs\): «caso c» era rosso ed è verde/);
  assert.match(t, /git checkout abcdef123456 -- <file>/);
});

// ─── Prima porta: chi corregge cambia un file di supporto della cartella del giro ───

test('un file di supporto cambiato rilancia tutte le prove della sua cartella, anche quelle che non lo nominano, e le rosse respingono', () => {
  const t = giro({
    [`${CARTELLA}/giro1-r1-a.spec.mjs`]: prova(caso('caso a', 'a')),
    [`${CARTELLA}/giro1-r2-b.spec.mjs`]: "import { dati } from './helpers/altro.mjs';\n" + caso('caso b', 'b'),
    [AIUTO]: "export { banco } from './dati.mjs';\n",
    [`${CARTELLA}/helpers/dati.mjs`]: banco('a'),
    [`${CARTELLA}/helpers/altro.mjs`]: banco('b'),
    'stato-a.txt': 'rotto\n', 'stato-b.txt': 'rotto\n',
  });
  try {
    t.scrivi(`${CARTELLA}/helpers/dati.mjs`, banco());
    t.commit('correzione che indebolisce l\'aiuto invece del codice');
    const e = controllaProveTolte({ shaPrima: t.critica, root: t.dir, lancia: t.lancia, prepara: preparaFinto, log: () => {} });
    assert.equal(e.ferma, true, 'com\'era, sul codice di adesso, la prova di a è ancora rossa');
    assert.match(e.testo, /giro1-r1-a\.spec\.mjs \(usa helpers\/dati\.mjs\)/);
    assert.match(e.testo, /file di supporto/);
    // Quale file carica una prova lo decide Playwright (una cartella col suo indice, un import senza estensione): non il nome scritto.
    assert.deepEqual(nomi(t.visti).sort(), ['giro1-r1-a.spec.mjs', 'giro1-r2-b.spec.mjs']);
    t.scrivi('stato-a.txt', 'corretto\n');
    t.scrivi('stato-b.txt', 'corretto\n');
    t.commit('correzione vera');
    assert.deepEqual(controllaProveTolte({ shaPrima: t.critica, root: t.dir, lancia: t.lancia, prepara: preparaFinto, log: () => {} }), { ferma: false, testo: '' });
  } finally {
    togliCartella(t.dir);
  }
});

test('un file aggiunto nella cartella del giro rilancia tutte le sue prove: accanto a un aiuto può prenderne il posto', () => {
  const t = giro({
    [`${CARTELLA}/giro1-r1-a.spec.mjs`]: prova(caso('caso a', 'a')),
    [`${CARTELLA}/giro1-r2-b.spec.mjs`]: "import { banco } from './helpers/altro.mjs';\n" + caso('caso b', 'b'),
    [AIUTO]: banco('a'), [`${CARTELLA}/helpers/altro.mjs`]: banco('b'), 'stato-a.txt': 'rotto\n', 'stato-b.txt': 'corretto\n',
  });
  try {
    t.scrivi(`${CARTELLA}/helpers/banco.js`, 'exports.banco = {};\n');
    t.commit('correzione che aggiunge un aiuto vuoto accanto a quello vero');
    const e = controllaProveTolte({ shaPrima: t.critica, root: t.dir, lancia: t.lancia, prepara: preparaFinto, log: () => {} });
    assert.equal(e.ferma, true, 'com\'era, senza il file nuovo, la prova di a è ancora rossa');
    assert.match(e.testo, /giro1-r1-a\.spec\.mjs \(usa helpers\/banco\.js\)/);
    assert.deepEqual(nomi(t.visti).sort(), ['giro1-r1-a.spec.mjs', 'giro1-r2-b.spec.mjs']);
  } finally {
    togliCartella(t.dir);
  }
});

test('un aiuto comune aggiunto che fa ombra a uno importato senza estensione: la prova si rilancia senza di lui', () => {
  const t = giro({
    [`${CARTELLA}/giro1-r1-a.spec.mjs`]: "import { x } from '../../helpers/zz-ombra';\n" + prova(caso('caso a', 'a')),
    [AIUTO]: banco('a'), 'tests/helpers/zz-ombra.mjs': 'export const x = 1;\n', 'stato-a.txt': 'rotto\n',
  });
  const log = [];
  try {
    t.scrivi('tests/helpers/zz-ombra.js', 'exports.x = 2;\n');
    t.commit('correzione che aggiunge un aiuto comune');
    const e = controllaProveTolte({ shaPrima: t.critica, root: t.dir, lancia: t.lancia, prepara: preparaFinto, log: (m) => log.push(m) });
    assert.equal(e.ferma, true);
    assert.match(e.testo, /giro1-r1-a\.spec\.mjs \(usa tests\/helpers\/zz-ombra\.js\)/);
    assert.match(log.join('\n'), /in una copia del ramo a parte: tests\/helpers\/zz-ombra\.js/);
    assert.equal(t.g('worktree', 'list').split('\n').length, 1, 'la copia a parte se ne va');
  } finally {
    togliCartella(t.dir);
  }
});

test('un aiuto importato senza estensione è una dipendenza; il nome di una prova scritto altrove no', () => {
  const testi = [
    { path: 'tests/verifica/746/giro1-r1-a.spec.mjs', testo: "import { a } from './helpers/a';" },
    { path: 'tests/verifica/746/giro1-r2-b.spec.mjs', testo: "import { b } from './helpers/ab';\nconst x = 'a';" },
    { path: 'tests/verifica/746/giro1-r3-c.spec.mjs', testo: "scrivi('giro1-r1-a.spec.mjs', '');" },
  ];
  assert.deepEqual(proveCheDipendono(testi, ['tests/verifica/746/helpers/a.mjs']).prove, ['tests/verifica/746/giro1-r1-a.spec.mjs']);
});

test('gli aiuti comuni dei test fuori dal giro sono supporto, le fixture comprese; i test e le prove no', () => {
  assert.deepEqual(aiutiFuoriDalGiro([
    'tests/fixtures/electron.mjs', 'tests/helpers/percorsi.mjs', 'tests/unit/x.test.mjs', 'tests/tabs.spec.mjs',
    'tests/verifica/746/helpers/banco.mjs', 'src/main/main.js', 'tests\\helpers\\dati.json',
  ]), ['tests/fixtures/electron.mjs', 'tests/helpers/percorsi.mjs', 'tests/helpers/dati.json']);
  const testi = [
    { path: 'tests/verifica/746/giro1-r1-a.spec.mjs', testo: "import { test } from '../../fixtures/electron.mjs';" },
    { path: 'tests/fixtures/electron.mjs', testo: "import { cartellaTemporanea } from '../helpers/percorsi.mjs';" },
    { path: 'tests/verifica/746/giro1-r2-b.spec.mjs', testo: "import { test } from '@playwright/test';" },
  ];
  const r = proveCheDipendono(testi, ['tests/helpers/percorsi.mjs']);
  assert.deepEqual(r, { prove: ['tests/verifica/746/giro1-r1-a.spec.mjs'], via: { 'tests/verifica/746/giro1-r1-a.spec.mjs': ['tests/helpers/percorsi.mjs'] } });
});

test('un aiuto comune fuori dal giro indebolito da chi corregge: la prova si rilancia con l\'aiuto com\'era, in una copia a parte', () => {
  const COMUNE = 'tests/helpers/banco-comune.mjs';
  const t = giro({
    [`${CARTELLA}/giro1-r1-a.spec.mjs`]: `import { banco } from '../../helpers/banco-comune.mjs';\n${caso('caso a', 'a')}`,
    [`${CARTELLA}/giro1-r2-b.spec.mjs`]: prova(caso('caso b', 'b')),
    [AIUTO]: banco('b'),
    [COMUNE]: banco('a'),
    'stato-a.txt': 'rotto\n', 'stato-b.txt': 'corretto\n',
  });
  try {
    t.scrivi(COMUNE, banco());
    t.commit('correzione che indebolisce l\'aiuto comune invece del codice');
    const e = controllaProveTolte({ shaPrima: t.critica, root: t.dir, lancia: t.lancia, prepara: preparaFinto, log: () => {} });
    assert.equal(e.ferma, true, 'con l\'aiuto com\'era la prova di a è ancora rossa');
    assert.match(e.testo, /giro1-r1-a\.spec\.mjs \(usa tests\/helpers\/banco-comune\.mjs\)/);
    assert.deepEqual(nomi(t.visti), ['giro1-r1-a.spec.mjs'], 'la prova che non usa l\'aiuto comune non si rilancia');
    assert.equal(readFileSync(resolve(t.dir, COMUNE), 'utf8'), banco(), 'il ramo resta com\'è: l\'aiuto vecchio vive solo nella copia');
    assert.equal(t.g('worktree', 'list').split('\n').length, 1, 'la copia a parte se ne va');
    assert.equal(t.g('status', '--porcelain'), '');
    t.scrivi('stato-a.txt', 'corretto\n');
    t.commit('correzione vera');
    assert.deepEqual(controllaProveTolte({ shaPrima: t.critica, root: t.dir, lancia: t.lancia, prepara: preparaFinto, log: () => {} }), { ferma: false, testo: '' });
  } finally {
    togliCartella(t.dir);
  }
});

test('#2546 uno strumento sotto tests/ che il ramo stava già correggendo è il lavoro: la prova del giro gira su quello nuovo', () => {
  const STRUMENTO = 'tests/agent/strumento.mjs';
  const COMUNE = 'tests/helpers/banco-comune.mjs';
  const R1 = `${CARTELLA}/giro1-r1-a.spec.mjs`;
  const t = giro({
    [R1]: `import { banco } from '../../agent/strumento.mjs';\n${caso('caso a', 'a')}`,
    [`${CARTELLA}/giro1-r2-b.spec.mjs`]: `import { banco } from '../../helpers/banco-comune.mjs';\n${caso('caso b', 'b')}`,
  }, {
    main: { [STRUMENTO]: banco('a'), [COMUNE]: banco('b'), 'stato-a.txt': 'rotto\n', 'stato-b.txt': 'rotto\n' },
    lavoro: { [STRUMENTO]: banco('a', 'z') },
  });
  const log = [];
  const controlla = () => controllaProveTolte({ shaPrima: t.critica, root: t.dir, lancia: t.lancia, prepara: preparaFinto, log: (m) => log.push(m) });
  try {
    t.scrivi(STRUMENTO, "export const banco = {\n  a: 'stato-nuovo.txt',\n};\n");
    t.scrivi('stato-nuovo.txt', 'corretto\n');
    t.commit('correzione dello strumento');
    assert.deepEqual(controlla(), { ferma: false, testo: '' }, 'lo strumento corretto è il lavoro: non si rimette com\'era');
    assert.deepEqual(t.visti, []);
    t.g('rm', '-q', R1);
    t.commit('tolta la prova del rilievo, chiusa da una prova durevole');
    assert.deepEqual(controlla(), { ferma: false, testo: '' }, 'com\'era, sullo strumento nuovo, la prova tolta è verde');
    assert.deepEqual(nomi(t.visti), ['giro1-r1-a.spec.mjs']);
    assert.match(log.join('\n'), /sono il suo lavoro: tests\/agent\/strumento\.mjs/);
    assert.doesNotMatch(log.join('\n'), /copia del ramo a parte/);
    // Un aiuto che il ramo non aveva toccato prima della critica resta un aiuto, anche con main.
    t.scrivi(COMUNE, banco());
    t.commit('correzione che indebolisce l\'aiuto comune invece del codice');
    const e = controlla();
    assert.equal(e.ferma, true, 'con l\'aiuto com\'era la prova di b è ancora rossa');
    assert.match(e.testo, /giro1-r2-b\.spec\.mjs \(usa tests\/helpers\/banco-comune\.mjs\)/);
    assert.doesNotMatch(e.testo, /strumento\.mjs/);
  } finally {
    togliCartella(t.dir);
  }
});

test('la configurazione di Playwright cambiata da chi corregge: tutte le prove del giro si rilanciano con quella di prima', () => {
  const CONFIG = 'playwright.config.js';
  const t = giro({
    [`${CARTELLA}/giro1-r1-a.spec.mjs`]: prova(caso('caso a', 'a')),
    [AIUTO]: banco('a'), [CONFIG]: 'export default {};\n', 'stato-a.txt': 'rotto\n',
  });
  const log = [];
  try {
    t.scrivi(CONFIG, "export default { grepInvert: /caso a/ };\n");
    t.commit('correzione che filtra il caso rosso');
    const e = controllaProveTolte({ shaPrima: t.critica, root: t.dir, lancia: t.lancia, prepara: preparaFinto, log: (m) => log.push(m) });
    assert.equal(e.ferma, true, 'con la configurazione di prima la prova di a è ancora rossa');
    assert.match(e.testo, /giro1-r1-a\.spec\.mjs \(usa playwright\.config\.js\)/);
    assert.match(log.join('\n'), /in una copia del ramo a parte: playwright\.config\.js/);
    assert.equal(readFileSync(resolve(t.dir, CONFIG), 'utf8'), "export default { grepInvert: /caso a/ };\n", 'il ramo resta com\'è');
    t.scrivi('stato-a.txt', 'corretto\n');
    t.commit('correzione vera');
    assert.deepEqual(controllaProveTolte({ shaPrima: t.critica, root: t.dir, lancia: t.lancia, prepara: preparaFinto, log: () => {} }), { ferma: false, testo: '' });
  } finally {
    togliCartella(t.dir);
  }
});

// ─── Seconda porta: la pulizia toglie righe da un file di supporto condiviso ───

const DUE_RILIEVI = () => ({
  [`${CARTELLA}/giro1-r1-a.spec.mjs`]: prova(caso('caso a', 'a')),
  [`${CARTELLA}/giro1-r2-b.spec.mjs`]: prova(caso('caso b', 'b')),
  [AIUTO]: banco('a', 'b'),
  'stato-a.txt': 'rotto\n', 'stato-b.txt': 'rotto\n',
});

test('un file di supporto non conta come prova tolta nella pulizia', () => {
  const t = giro(DUE_RILIEVI());
  try {
    t.togli(AIUTO, "b: 'stato-b.txt'");
    t.commit('pulizia che tocca solo l\'aiuto');
    const solo = controllaPulizia({ shaCritica: t.critica, root: t.dir });
    assert.equal(solo.ok, false);
    assert.match(solo.motivo, /nessuna prova del giro \(un file di supporto non è una prova\)/);
    assert.equal(puliziaDelPass(t.critica, [{ sha: t.g('rev-parse', 'HEAD'), by: 'release:verifier' }], t.dir), '', 'nemmeno dopo un pass');
    t.g('rm', '-q', `${CARTELLA}/giro1-r2-b.spec.mjs`);
    t.commit('e la prova messa da parte');
    const c = controllaPulizia({ shaCritica: t.critica, root: t.dir });
    assert.equal(c.ok, true, c.motivo);
    assert.deepEqual(c.files, [`${CARTELLA}/giro1-r2-b.spec.mjs`]);
  } finally {
    togliCartella(t.dir);
  }
});

test('la pulizia che toglie righe di un aiuto rilancia tutte le prove della sua cartella, anche quelle che non lo nominano', () => {
  const t = giro({ ...DUE_RILIEVI(), [`${CARTELLA}/giro1-r3-c.spec.mjs`]: "import { x } from './lib';\n" + caso('caso c') });
  try {
    t.g('rm', '-q', `${CARTELLA}/giro1-r2-b.spec.mjs`);
    t.togli(AIUTO, "b: 'stato-b.txt'");
    const sha = t.commit('pulizia');
    controllaCasiDellaPulizia({ shaCritica: t.critica, sha, root: t.dir, lancia: t.lancia, prepara: preparaFinto, log: () => {} });
    assert.deepEqual([...new Set(nomi(t.visti))].sort(), ['giro1-r1-a.spec.mjs', 'giro1-r3-c.spec.mjs']);
  } finally {
    togliCartella(t.dir);
  }
});

test('la pulizia che toglie da un aiuto condiviso la riga di un rilievo da correggere non si registra', () => {
  const t = giro(DUE_RILIEVI());
  try {
    t.g('rm', '-q', `${CARTELLA}/giro1-r2-b.spec.mjs`);
    t.togli(AIUTO, "a: 'stato-a.txt'");
    const sha = t.commit('pulizia che toglie anche la riga di a');
    const e = controllaCasiDellaPulizia({ shaCritica: t.critica, sha, root: t.dir, lancia: t.lancia, prepara: preparaFinto, log: () => {} });
    assert.equal(e.ferma, true);
    assert.match(e.testo, /giro1-r1-a\.spec\.mjs \(usa helpers\/banco\.mjs\): «caso a» era rosso ed è verde/);
    assert.ok(t.visti.every((v) => v.json), 'l\'esito si chiede per caso');
  } finally {
    togliCartella(t.dir);
  }
  const giusta = giro(DUE_RILIEVI());
  try {
    giusta.g('rm', '-q', `${CARTELLA}/giro1-r2-b.spec.mjs`);
    giusta.togli(AIUTO, "b: 'stato-b.txt'");
    const sha = giusta.commit('pulizia: la prova di b e la sua riga nell\'aiuto');
    assert.deepEqual(controllaCasiDellaPulizia({ shaCritica: giusta.critica, sha, root: giusta.dir, lancia: giusta.lancia, prepara: preparaFinto, log: () => {} }),
      { ferma: false, testo: '' });
    // Anche rossa dopo la pulizia si rilancia com'era: un caso rosso tolto non spegne la prova (#746.1).
    assert.deepEqual(nomi(giusta.visti), ['giro1-r1-a.spec.mjs', 'giro1-r1-a.spec.mjs']);
  } finally {
    togliCartella(giusta.dir);
  }
});

// ─── Terza porta: in una prova che copre più rilievi la pulizia toglie anche la riga di uno da correggere ───

test('in una prova di due rilievi la pulizia che toglie anche la verifica di quello da correggere non si registra', () => {
  const file = `${CARTELLA}/giro1-r2-r3-bc.spec.mjs`;
  const t = giro({ [file]: prova(caso('caso b', 'b'), caso('caso c', 'c')), [AIUTO]: banco('b', 'c'), 'stato-b.txt': 'rotto\n', 'stato-c.txt': 'rotto\n' });
  try {
    t.scrivi(file, prova(`test('caso c', () => {\n});\n`));
    const sha = t.commit('pulizia: tolto il caso b e la verifica di c');
    const e = controllaCasiDellaPulizia({ shaCritica: t.critica, sha, root: t.dir, lancia: t.lancia, prepara: preparaFinto, log: () => {} });
    assert.equal(e.ferma, true);
    assert.match(e.testo, /giro1-r2-r3-bc\.spec\.mjs: «caso c» era rosso ed è verde/);
    t.scrivi(file, prova());
    const vuota = t.commit('pulizia: tolti tutti e due i casi');
    assert.match(controllaCasiDellaPulizia({ shaCritica: t.critica, sha: vuota, root: t.dir, lancia: t.lancia, prepara: preparaFinto, log: () => {} }).testo,
      /giro1-r2-r3-bc\.spec\.mjs: non ha più un caso rosso/);
    t.scrivi(file, prova(caso('caso c', 'c')));
    const giusta = t.commit('pulizia: tolto solo il caso b');
    assert.equal(controllaCasiDellaPulizia({ shaCritica: t.critica, sha: giusta, root: t.dir, lancia: t.lancia, prepara: preparaFinto, log: () => {} }).ferma, false);
  } finally {
    togliCartella(t.dir);
  }
});

test('in una prova di tre rilievi un caso spento si vede anche se un altro resta rosso', () => {
  const file = `${CARTELLA}/giro1-r2-r3-r4-bcd.spec.mjs`;
  const t = giro({
    [file]: prova(caso('caso b', 'b'), caso('caso c', 'c'), caso('caso d', 'd')), [AIUTO]: banco('b', 'c', 'd'),
    'stato-b.txt': 'rotto\n', 'stato-c.txt': 'rotto\n', 'stato-d.txt': 'rotto\n',
  });
  try {
    t.scrivi(file, prova(`test('caso c', () => {\n});\n`, caso('caso d', 'd')));
    const sha = t.commit('pulizia: tolto b e la verifica di c, d resta rosso');
    const e = controllaCasiDellaPulizia({ shaCritica: t.critica, sha, root: t.dir, lancia: t.lancia, prepara: preparaFinto, log: () => {} });
    assert.equal(e.ferma, true, 'il file è ancora rosso per d, ma c si è spento');
    assert.match(e.testo, /«caso c» era rosso ed è verde/);
    assert.doesNotMatch(e.testo, /«caso d»/);
  } finally {
    togliCartella(t.dir);
  }
});

test('un caso rosso tolto per intero dalla pulizia è di un rilievo messo da parte solo se il titolo, o il file, lo dice', () => {
  assert.deepEqual(numeriDelTitolo('r2 prima porta'), [2]);
  assert.deepEqual(numeriDelTitolo('r1-r3 insieme'), [1, 3]);
  assert.deepEqual(numeriDelTitolo('caso r2d2, br2'), []);
  const rossa = (casi) => ({ rossa: true, casi });
  const prima = rossa({ 'r1 a': false, 'r2 prima porta': false, 'r2 seconda porta': false, 'r2 già verde': true });
  const f = `${CARTELLA}/giro1-r1-r2-x.spec.mjs`;
  assert.deepEqual(casiToltiNonMessi(f, prima, rossa({ 'r2 prima porta': false, 'r2 seconda porta': false }), [1]), [],
    'tolto il caso di r1, messo da parte, e uno verde, che non conta');
  assert.deepEqual(casiToltiNonMessi(f, prima, rossa({ 'r1 a': false, 'r2 seconda porta': false }), [1]), ['r2 prima porta']);
  assert.deepEqual(casiToltiNonMessi(f, prima, rossa({ 'gruppo › r2 prima porta': false, 'r2 seconda porta': false }), [1]), [],
    'un caso finito dentro un describe non è tolto');
  const senza = rossa({ a: false, b: false });
  assert.deepEqual(casiToltiNonMessi(`${CARTELLA}/giro1-r1-r2-x.spec.mjs`, senza, rossa({ b: false }), [1]), ['a'], 'senza numero nel titolo decide il file, e copre anche r2');
  assert.deepEqual(casiToltiNonMessi(`${CARTELLA}/giro1-r1-x.spec.mjs`, senza, rossa({ b: false }), [1]), [], 'il file è solo di r1, messo da parte');
  assert.deepEqual(casiToltiNonMessi(f, prima, rossa({}), undefined), [], 'senza i numeri dei messi da parte non si giudica');
  assert.deepEqual(casiToltiNonMessi(f, { rossa: true, casi: null }, rossa({}), [1]), []);
  const t = testoCasiSpenti([{ f, spenti: [], tolti: ['r2 prima porta'], vuota: false }], {}, 'abcdef1234567890');
  assert.match(t, /giro1-r1-r2-x\.spec\.mjs: «r2 prima porta» era rosso ed è stato tolto, ma non è di un rilievo messo da parte/);
  assert.match(t, /titolo ne porta il numero \(r<n>\)/);
});

test('la pulizia che toglie per intero il caso rosso di un rilievo da correggere non si registra, anche se un altro resta rosso', () => {
  const file = `${CARTELLA}/giro1-r1-r2-due-porte.spec.mjs`;
  const t = giro({
    [file]: prova(caso('r1 messo da parte', 'a'), caso('r2 prima porta', 'b'), caso('r2 seconda porta', 'c')), [AIUTO]: banco('a', 'b', 'c'),
    'stato-a.txt': 'rotto\n', 'stato-b.txt': 'rotto\n', 'stato-c.txt': 'rotto\n',
  });
  const opz = { shaCritica: t.critica, root: t.dir, lancia: t.lancia, prepara: preparaFinto, log: () => {}, messi: [1] };
  try {
    t.scrivi(file, prova(caso('r2 seconda porta', 'c')));
    const e = controllaCasiDellaPulizia({ ...opz, sha: t.commit('pulizia: tolti r1 e la prima porta di r2') });
    assert.equal(e.ferma, true, 'la prima porta di r2 era rossa e la pulizia l\'ha tolta');
    assert.match(e.testo, /«r2 prima porta» era rosso ed è stato tolto/);
    assert.doesNotMatch(e.testo, /«r1 messo da parte»/);
    t.scrivi(file, prova(caso('r2 prima porta', 'b'), caso('r2 seconda porta', 'c')));
    assert.deepEqual(controllaCasiDellaPulizia({ ...opz, sha: t.commit('pulizia: tolto solo r1') }), { ferma: false, testo: '' });
  } finally {
    togliCartella(t.dir);
  }
});

test('dopo una pulizia che toglie righe da un aiuto, la consegna rilancia le prove che lo usano com\'erano dopo di lei', () => {
  const t = giro(DUE_RILIEVI());
  try {
    t.g('rm', '-q', `${CARTELLA}/giro1-r2-b.spec.mjs`);
    t.togli(AIUTO, "b: 'stato-b.txt'");
    const pulizia = t.commit('pulizia');
    t.scrivi('altro.js', 'una correzione che non tocca a\n');
    t.commit('correzione a metà');
    const opz = { shaPrima: pulizia, root: t.dir, lancia: t.lancia, prepara: preparaFinto, conPulizia: true, shaCritica: t.critica, log: () => {} };
    const e = controllaProveTolte(opz);
    assert.equal(e.ferma, true, 'la prova di a non è stata toccata da chi corregge, ma la pulizia le ha cambiato l\'aiuto');
    assert.match(e.testo, /giro1-r1-a\.spec\.mjs \(usa helpers\/banco\.mjs\)/);
    t.scrivi('stato-a.txt', 'corretto\n');
    t.commit('correzione di a');
    assert.deepEqual(controllaProveTolte(opz), { ferma: false, testo: '' });
  } finally {
    togliCartella(t.dir);
  }
});

// ─── I due comandi veri della pulizia, locale e routine, passano da questo controllo ───

test('le due pulizie, locale e routine, rilanciano le prove toccate prima di registrare', () => {
  const locale = readFileSync(resolve(ROOT, 'scripts', 'verify-local.mjs'), 'utf8');
  const routine = sorgenteDispatch(ROOT);
  assert.match(locale, /controllaCasiDellaPulizia\(\{ shaCritica: controllo\.prima \|\| aperto\.pending\.sha, sha: controllo\.sha, root: ROOT/);
  assert.match(routine, /controllaCasiDellaPulizia\(\{\s*shaCritica: controllo\.prima \|\| st\.verifierSha, sha: controllo\.sha, root: ROOT/);
  // Dopo le correzioni la pulizia si confronta col commit prima di lei, e anche un caso verde da correggere non esce (#747).
  for (const testo of [locale, routine]) assert.match(testo, /controllaCasiDellaPulizia\(\{[^}]*dopo: !!controllo\.dopo/);
});

function esegui(script, argv, env, cwd) {
  return new Promise((r) => {
    execFile(process.execPath, [resolve(ROOT, 'scripts', script), ...argv], { cwd, env: { ...process.env, ...env } },
      (err, so, se) => r({ code: err ? (err.code ?? 1) : 0, testo: `${so || ''}\n${se || ''}` }));
  });
}

test('dispatch --record-pulizia respinge la pulizia che spegne il caso da correggere, e registra quella giusta', async () => {
  const file = `${CARTELLA}/giro1-r1-r2-ab.spec.mjs`;
  const t = giro({ [file]: prova(caso('r1 caso a', 'a'), caso('r2 caso b', 'b')), [AIUTO]: banco('a', 'b'), 'stato-a.txt': 'rotto\n', 'stato-b.txt': 'rotto\n' });
  const stato = resolve(t.dir, 'stato', 'fid-746.json');
  mkdirSync(dirname(stato), { recursive: true });
  writeFileSync(stato, JSON.stringify({
    id: 'fid-746', branch: 'worker/746', verifierVerdict: 'fix-pending', verifierSha: t.critica,
    messiDaParteGiro: { sha: t.critica, n: 1, numeri: [2] }, checkpoints: [{ sha: t.critica, by: 'verifier:fix' }],
  }));
  const env = {
    FILO_REPO_ROOT: t.dir, FILO_DISPATCH_STATE_DIR: resolve(t.dir, 'stato'), FILO_ROUTINES_ENABLED: '1', FILO_ROUTINE_API: 'http://127.0.0.1:9',
    FILO_ROUTINE_TICKET: 'biglietto-di-prova', FILO_ROUTINE_ROLE: 'verifier', FILO_NO_BEAT: '1', DISPLAY: process.env.DISPLAY || ':0',
    PATH: `${resolve(t.dir, 'bin')}${delimiter}${process.env.PATH}`,
  };
  try {
    t.scrivi(file, prova(`test('r1 caso a', () => {\n});\n`));
    t.commit('pulizia: tolto b e la verifica di a');
    const no = await esegui('dispatch.mjs', ['--record-pulizia', 'fid-746'], env, t.dir);
    assert.notEqual(no.code, 0, no.testo);
    assert.match(no.testo, /«r1 caso a» era rosso ed è verde/);
    assert.equal(JSON.parse(readFileSync(stato, 'utf8')).puliziaSha || '', '', 'la pulizia non è registrata');
    t.scrivi(file, prova(caso('r1 caso a', 'a')));
    const giusta = t.commit('pulizia: tolto solo il caso b');
    const si = await esegui('dispatch.mjs', ['--record-pulizia', 'fid-746'], env, t.dir);
    assert.equal(si.code, 0, si.testo);
    assert.equal(JSON.parse(readFileSync(stato, 'utf8')).puliziaSha, giusta);
  } finally {
    togliCartella(t.dir);
  }
});

test('verify-local pulizia respinge allo stesso modo la pulizia che spegne il caso da correggere', async () => {
  const { withRequest, withCritique } = await import('../../scripts/verify-local.mjs');
  const ramo = 'claude/prova-giro';
  const cartella = 'tests/verifica/locale-prova-giro';
  const file = `${cartella}/giro1-r2-r3-bc.spec.mjs`;
  const t = giro({
    [file]: `import { banco } from './helpers/banco.mjs';\n${caso('r2 caso b', 'b')}${caso('r3 caso c', 'c')}`,
    [`${cartella}/helpers/banco.mjs`]: banco('b', 'c'), 'stato-b.txt': 'rotto\n', 'stato-c.txt': 'rotto\n',
  }, { ramo });
  const r = withCritique(withRequest({}, ramo, { request: 'richiesta di prova', sha: t.avvio }), ramo, {
    critique: 'Provato il giro, riassunto.\n[2i] la cosa a non funziona.\n[1i?] scelta di gusto sulla b.\n[1i] la cosa c non funziona.',
    sha: t.critica, caps: { cap3: 2, cap2: 2, cap1: 1 },
  });
  assert.equal(r.outcome, 'fix', r.reason);
  mkdirSync(resolve(t.dir, '.claude'), { recursive: true });
  writeFileSync(resolve(t.dir, '.claude', 'verify-local.json'), JSON.stringify(r.state));
  const env = { FILO_REPO_ROOT: t.dir, DISPLAY: process.env.DISPLAY || ':0', PATH: `${resolve(t.dir, 'bin')}${delimiter}${process.env.PATH}` };
  const entry = () => JSON.parse(readFileSync(resolve(t.dir, '.claude', 'verify-local.json'), 'utf8'))[ramo];
  try {
    t.scrivi(file, `import { banco } from './helpers/banco.mjs';\ntest('r3 caso c', () => {\n});\n`);
    t.commit('pulizia: tolto b e la verifica di c');
    const no = await esegui('verify-local.mjs', ['pulizia'], env, t.dir);
    assert.notEqual(no.code, 0, no.testo);
    assert.match(no.testo, /«r3 caso c» era rosso ed è verde/);
    assert.equal(entry().pending.shaPulizia, undefined);
    t.scrivi(file, `import { banco } from './helpers/banco.mjs';\n${caso('r3 caso c', 'c')}`);
    const giusta = t.commit('pulizia: tolto solo il caso b');
    const si = await esegui('verify-local.mjs', ['pulizia'], env, t.dir);
    assert.equal(si.code, 0, si.testo);
    assert.equal(entry().pending.shaPulizia, giusta);
  } finally {
    togliCartella(t.dir);
  }
});

// ─── #747: il caso dimenticato dalla pulizia esce con una pulizia dopo le correzioni ───

test('#747 la pulizia dopo le correzioni toglie il caso dimenticato di un messo da parte, non quello di uno da correggere, nemmeno verde', () => {
  const file = `${CARTELLA}/giro1-r1-r2-ab.spec.mjs`;
  const t = giro({ [file]: prova(caso('r1 caso a', 'a'), caso('r2 caso b', 'b')), [AIUTO]: banco('a', 'b'), 'stato-a.txt': 'rotto\n', 'stato-b.txt': 'rotto\n' });
  const opz = { root: t.dir, lancia: t.lancia, prepara: preparaFinto, log: () => {} };
  const consegna = (pulizieDopo) => controllaProveTolte({ ...opz, shaPrima: t.critica, conPulizia: false, shaCritica: t.critica, numeri: [2], avvio: t.avvio, pulizieDopo });
  const pulizia = () => {
    const c = controllaPulizia({ shaCritica: t.critica, root: t.dir, avvio: t.avvio });
    assert.equal(c.ok, true, c.motivo);
    assert.equal(c.dopo, true);
    return { c, casi: controllaCasiDellaPulizia({ ...opz, shaCritica: c.prima, sha: c.sha, messi: [2], dopo: true }) };
  };
  try {
    t.scrivi('stato-a.txt', 'corretto\n');
    t.commit('correzione di a');
    t.scrivi(file, prova(caso('r1 caso a', 'a')));
    t.commit('via il caso di b, insieme alla correzione');
    const respinta = consegna([]);
    assert.equal(respinta.ferma, true);
    assert.match(respinta.testo, /giro1-r1-r2-ab\.spec\.mjs \(r2\)/, 'rosso è solo il caso di r2, messo da parte: lo dice il suo titolo');
    assert.match(respinta.testo, /Registra la pulizia/);
    assert.doesNotMatch(respinta.testo, /correggi finché/i);

    t.g('revert', '--no-edit', 'HEAD');
    t.scrivi(file, prova());
    t.commit('pulizia che toglie anche il caso di a, ormai verde');
    const larga = pulizia();
    assert.equal(larga.casi.ferma, true, 'il caso di r1 è verde ma è di un rilievo da correggere: non esce con la pulizia');
    assert.match(larga.casi.testo, /«r1 caso a» è stato tolto, ma non è di un rilievo messo da parte/);
    assert.match(larga.casi.testo, /git revert --no-edit HEAD/);

    t.g('revert', '--no-edit', 'HEAD');
    t.scrivi(file, prova(caso('r1 caso a', 'a')));
    const giusta = t.commit('pulizia: solo il caso di b');
    const buona = pulizia();
    assert.deepEqual(buona.casi, { ferma: false, testo: '' }, 'resta solo il caso di a, già verde: niente da spiegare');
    t.visti.length = 0;
    assert.deepEqual(consegna([giusta]), { ferma: false, testo: '' });
    assert.deepEqual(nomi(t.visti), ['giro1-r1-r2-ab.spec.mjs'], 'si rilancia com\'era dopo la pulizia: il caso di a');
    t.scrivi('stato-a.txt', 'rotto\n');
    t.commit('a si rompe di nuovo');
    const rotta = consegna([giusta]);
    assert.equal(rotta.ferma, true, 'quello che resta dopo la pulizia è ancora controllato');
    assert.match(rotta.testo, /giro1-r1-r2-ab\.spec\.mjs\n[\s\S]*correggi finché è verde/);
  } finally {
    togliCartella(t.dir);
  }
});

test('#747 dispatch: la consegna manda alla pulizia la prova dimenticata, e la pulizia dopo le correzioni la lascia uscire', async () => {
  const [a, b, bis] = ['giro1-r1-a', 'giro1-r2-b', 'giro1-r2-bis'].map((n) => `${CARTELLA}/${n}.spec.mjs`);
  const t = giro({
    [a]: prova(caso('caso a', 'a')), [b]: prova(caso('caso b', 'b')), [bis]: prova(caso('ancora b', 'b')), [AIUTO]: banco('a', 'b'),
    'stato-a.txt': 'rotto\n', 'stato-b.txt': 'rotto\n',
  });
  const stato = resolve(t.dir, 'stato', 'fid-747.json');
  mkdirSync(dirname(stato), { recursive: true });
  writeFileSync(stato, JSON.stringify({
    id: 'fid-747', branch: 'worker/746', verifierVerdict: 'fix-pending', verifierSha: t.critica,
    messiDaParteGiro: { sha: t.critica, n: 1, numeri: [2], avvio: t.avvio }, checkpoints: [{ sha: t.critica, by: 'verifier:fix' }],
  }));
  const env = {
    FILO_REPO_ROOT: t.dir, FILO_TOOLS_ROOT: t.dir, FILO_DISPATCH_STATE_DIR: resolve(t.dir, 'stato'), FILO_ROUTINES_ENABLED: '1',
    FILO_ROUTINE_API: 'http://127.0.0.1:9', FILO_ROUTINE_TICKET: 'biglietto-di-prova', FILO_ROUTINE_ROLE: 'verifier', FILO_NO_BEAT: '1',
    DISPLAY: process.env.DISPLAY || ':0', PATH: `${resolve(t.dir, 'bin')}${delimiter}${process.env.PATH}`,
  };
  const leggi = () => JSON.parse(readFileSync(stato, 'utf8'));
  const REPORT = 'Corretta la cosa a: adesso funziona, provata con la sua prova del giro e a mano. Lasciata stare la b, messa da parte.';
  try {
    t.g('rm', '-q', b);
    const prima = t.commit('pulizia che dimentica il bis');
    const p1 = await esegui('dispatch.mjs', ['--record-pulizia', 'fid-747'], env, t.dir);
    assert.equal(p1.code, 0, p1.testo);
    assert.equal(leggi().puliziaSha, prima);

    t.scrivi('stato-a.txt', 'corretto\n');
    t.g('rm', '-q', bis);
    t.commit('correzione, e via anche il bis');
    const no = await esegui('dispatch.mjs', ['--record-fixed', 'fid-747', REPORT, '--motivo', 'ripresa'], env, t.dir);
    assert.equal(no.code, 1, no.testo);
    assert.match(no.testo, /giro1-r2-bis\.spec\.mjs \(r2\)/);
    assert.match(no.testo, /node scripts\/dispatch\.mjs --record-pulizia fid-747/);
    assert.doesNotMatch(no.testo, /correggi finché/i);

    const mista = await esegui('dispatch.mjs', ['--record-pulizia', 'fid-747'], env, t.dir);
    assert.notEqual(mista.code, 0, 'la correzione sta nello stesso commit');
    assert.match(mista.testo, /un commit a parte, l'ultimo/);

    t.g('checkout', prima, '--', bis); t.commit('rimessa com\'era');
    t.g('rm', '-q', bis);
    const dopo = t.commit('pulizia dopo le correzioni');
    const p2 = await esegui('dispatch.mjs', ['--record-pulizia', 'fid-747'], env, t.dir);
    assert.equal(p2.code, 0, p2.testo);
    assert.match(p2.testo, /pulizia dopo le correzioni registrata/);
    assert.equal(leggi().puliziaSha, prima, 'la base della consegna non si sposta');
    assert.deepEqual(leggi().pulizieDopo, [dopo]);

    const si = await esegui('dispatch.mjs', ['--record-fixed', 'fid-747', REPORT, '--motivo', 'ripresa'], env, t.dir);
    assert.equal(si.code, 3, `superato il controllo, la consegna arriva al server (che qui è giù): ${si.testo}`);
    assert.doesNotMatch(si.testo, /Consegna respinta/);
  } finally {
    togliCartella(t.dir);
  }
});

// ─── #2838: una prova del giro con un difetto suo si ripara al suo posto, senza riaprire la porta di #679 ───

// La prova di #2798.1: il caso controlla il codice (`a`) e, per una corsa sua, anche `corsa`, rossa su ogni codice.
const RIPARATA = `${CARTELLA}/giro1-r1-premere-una-voce.spec.mjs`;
const SEGNO = '// prova riparata: l ascoltatore del clic si registrava dopo il clic\n';
const conCorsa = () => giro({
  [RIPARATA]: prova(caso('r1 premere una voce', 'a', 'corsa')),
  [AIUTO]: banco('a', 'corsa'), 'stato-a.txt': 'rotto\n', 'stato-corsa.txt': 'rotto\n',
});
const controlla = (t, log = () => {}) => controllaProveTolte({ shaPrima: t.critica, root: t.dir, lancia: t.lancia, prepara: preparaFinto, log });

test('la riga della prova riparata si legge col suo perché, e senza perché non vale', () => {
  assert.equal(motivoRiparata(`import x from 'y';\n${SEGNO}test('a', () => {});`), 'l ascoltatore del clic si registrava dopo il clic');
  assert.equal(motivoRiparata('  //prova riparata:   attesa sbagliata  \r\n'), 'attesa sbagliata');
  for (const no of ['', '// prova riparata:', '// prova riparata:   \n', "const s = 'prova riparata: no';", null]) assert.equal(motivoRiparata(no), '');
});

test('una prova riparata deve passare sul codice nuovo e restare rossa sugli stessi casi su quello della critica', () => {
  const e = (casi) => ({ rossa: Object.values(casi).includes(false), casi });
  const buona = { motivo: 'corsa', nuovaDopo: e({ 'g › a': true }), vecchiaPrima: e({ 'g › a': false, b: true }), nuovaPrima: e({ a: false, b: true }) };
  assert.equal(esitoRiparazione(buona), '', 'il caso si ritrova dal suo titolo anche fuori dal describe');
  assert.match(esitoRiparazione({ ...buona, motivo: '' }), /non porta la riga/);
  assert.match(esitoRiparazione({ ...buona, nuovaDopo: e({ 'g › a': false }) }), /rossa anche sul codice nuovo/);
  assert.match(esitoRiparazione({ ...buona, nuovaPrima: e({ 'g › a': true, b: false }) }), /non è più rossa su «g › a»/);
  assert.match(esitoRiparazione({ ...buona, nuovaPrima: e({ 'altro titolo': false }) }), /non è più rossa su «g › a»/, 'un titolo cambiato non si ritrova');
  assert.match(esitoRiparazione({ ...buona, vecchiaPrima: e({ a: true }) }), /non riproduceva un rilievo/);
  assert.match(esitoRiparazione({ ...buona, nuovaPrima: { rossa: true, casi: null } }), /esito di ogni caso/);
});

test('#2798.1: la prova del giro con la corsa, riparata e dichiarata, passa la consegna; senza la riga no', () => {
  const t = conCorsa();
  try {
    t.scrivi('stato-a.txt', 'corretto\n');
    t.scrivi(RIPARATA, prova(caso('r1 premere una voce', 'a')));
    t.commit('correzione, e la corsa tolta dalla prova');
    const senza = controlla(t);
    assert.equal(senza.ferma, true, 'senza la riga resta il rifiuto di sempre');
    assert.match(senza.testo, /si\s+ripara al suo posto/);
    assert.match(senza.testo, /giro1-r1-premere-una-voce\.spec\.mjs: non porta la riga «\/\/ prova riparata:/);
    assert.equal(t.visti.length, 1, 'senza la riga non si prova altro');
    assert.deepEqual(proveRiparateNelGiro('#746', t.dir), []);

    t.scrivi(RIPARATA, SEGNO + prova(caso('r1 premere una voce', 'a')));
    t.commit('la riparazione dichiarata');
    t.visti.length = 0;
    const log = [];
    const si = controlla(t, (m) => log.push(m));
    assert.equal(si.ferma, false, si.testo);
    assert.match(si.testo, /è riparata/);
    assert.match(si.testo, /giro1-r1-premere-una-voce\.spec\.mjs: l ascoltatore del clic/);
    assert.equal(t.visti.length, 4, 'com\'era sul codice nuovo, com\'è sul nuovo, com\'era e com\'è su quello della critica');
    assert.ok(log.some((m) => /sul codice della critica, come sono adesso/.test(m)));
    assert.deepEqual(t.g('worktree', 'list').split('\n').length, 1, 'le copie del codice della critica se ne vanno');

    const lista = proveRiparateNelGiro('#746', t.dir);
    assert.deepEqual(lista, [{ prova: RIPARATA, motivo: 'l ascoltatore del clic si registrava dopo il clic' }]);
    const nota = testoRiparatePerChiVerifica(lista);
    assert.match(nota, /## Prove del giro riparate da chi ha corretto/);
    assert.match(nota, /git log -p -- <file>/);
    assert.match(nota, /togli la riga «\/\/ prova riparata:»/);
    assert.equal(testoRiparatePerChiVerifica([]), '');
    for (const storto of ['', '#..', '#7/../746', null]) assert.deepEqual(proveRiparateNelGiro(storto, t.dir), []);
  } finally {
    togliCartella(t.dir);
  }
});

test('#679: con la riga, una prova svuotata, rinominata o tolta insieme a una correzione finta respinge ancora', () => {
  const t = conCorsa();
  try {
    t.scrivi(RIPARATA, SEGNO + prova(caso('r1 premere una voce')));
    t.commit('correzione finta: la prova non controlla più niente');
    const vuota = controlla(t);
    assert.equal(vuota.ferma, true, 'verde anche sul codice della critica: non riproduce più il rilievo');
    assert.match(vuota.testo, /non è più rossa su «r1 premere una voce»: non riproduce più il rilievo/);

    t.scrivi('stato-a.txt', 'corretto\n');
    t.scrivi(RIPARATA, SEGNO + prova(caso('un altro titolo', 'a')));
    t.commit('correzione vera, ma il caso cambia titolo');
    assert.match(controlla(t).testo, /non è più rossa su «r1 premere una voce»/, 'il caso rosso si riconosce dal titolo');

    t.scrivi('stato-a.txt', 'rotto\n');
    t.scrivi(RIPARATA, SEGNO + prova(caso('r1 premere una voce', 'a')));
    t.commit('la prova riparata, il codice no');
    const aperta = controlla(t);
    assert.equal(aperta.ferma, true);
    assert.match(aperta.testo, /rossa anche sul codice nuovo/);

    t.scrivi('stato-a.txt', 'corretto\n');
    t.g('rm', '-q', RIPARATA);
    t.commit('correzione, e la prova rossa via');
    const tolta = controlla(t);
    assert.equal(tolta.ferma, true, 'una prova tolta non si ripara');
    assert.match(tolta.testo, /è stata tolta: una prova del giro con un difetto si ripara al suo posto/);
  } finally {
    togliCartella(t.dir);
  }
});

test('una prova riparata non passa grazie a un aiuto comune indebolito: sul codice nuovo l\'aiuto torna com\'era', () => {
  const COMUNE = 'tests/helpers/comune.mjs';
  const usaComune = (...k) => `import { banco } from '../../helpers/comune.mjs';\n${caso('r1 premere una voce', ...k)}`;
  const t = giro({ [RIPARATA]: usaComune('a', 'corsa'), [COMUNE]: banco('a', 'corsa'), 'stato-a.txt': 'rotto\n', 'stato-corsa.txt': 'rotto\n' });
  try {
    t.scrivi(COMUNE, banco());
    t.scrivi(RIPARATA, SEGNO + usaComune('a'));
    t.commit('aiuto svuotato invece del codice, e la prova dichiarata riparata');
    const e = controlla(t);
    assert.equal(e.ferma, true, e.testo);
    assert.match(e.testo, /giro1-r1-premere-una-voce\.spec\.mjs: com'è adesso è rossa anche sul codice nuovo/);
  } finally {
    togliCartella(t.dir);
  }
});
