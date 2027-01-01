// La prova del test nuovo (#2505): su un ramo di prova in un repo temporaneo, il caso che prova il lavoro esce rosso senza
// e verde con; un caso verde anche senza il lavoro esce segnalato. I test girano davvero (node --test), Playwright no.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { apriCopia, cartellaDelleDipendenze, corriFile, esitiDaPlaywright, esitiDaTap, esitoCoiModuli, esitoDelCaso, provaTestNuovi, testNuoviDelRamo, testoDellaProva } from '../../scripts/lib/prova-test-nuovi.mjs';
import { memoriaDeiGiri } from '../../scripts/lib/memoria-prova-nuovi.mjs';
import { leggiConsegna } from '../../scripts/lib/consegna.mjs';
import { fileConsegna } from '../helpers/consegnaDiProva.mjs';
import { cloneDellUltimaProva, esitoSalvato, provaDelRamo } from '../../scripts/prova-test-nuovi.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
// Le dipendenze dove Node le trova risalendo, non REPO/node_modules: nella prova sulla fusione stanno sopra il
// worktree, e il collegamento a una cartella che non c'è lasciava la copia senza Playwright (#2505).
const MODULI = dirname(dirname(dirname(createRequire(join(REPO, 'package.json')).resolve('@playwright/test/package.json'))));

function ramoDiProva() {
  const root = cartellaTemporanea('filo-prova-nuovi-test-');
  const g = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
  const scrivi = (f, t) => { mkdirSync(join(root, f, '..'), { recursive: true }); writeFileSync(join(root, f), t); };
  g('init', '-q', '-b', 'main');
  g('config', 'user.email', 'prova@example.invalid');
  g('config', 'user.name', 'prova');
  g('config', 'core.hooksPath', join(root, '.git', 'nessun-gancio'));
  scrivi('src/somma.mjs', 'export const somma = (a, b) => a - b;\n');
  scrivi('tests/unit/vecchio.test.mjs', "import { test } from 'node:test';\ntest('vecchio caso', () => {});\n");
  g('add', '-A'); g('commit', '-qm', 'base');
  const base = g('rev-parse', 'HEAD');
  g('checkout', '-qb', 'lavoro');
  scrivi('src/somma.mjs', 'export const somma = (a, b) => a + b;\n');
  scrivi('tests/unit/somma.test.mjs', [
    "import { test } from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { somma } from '../../src/somma.mjs';",
    "test('somma due numeri', () => { assert.equal(somma(2, 3), 5); });",
    "test('somma col neutro', () => { assert.equal(somma(4, 0), 4); });",
    '',
  ].join('\n'));
  g('add', '-A'); g('commit', '-qm', 'lavoro');
  return { root, base, head: g('rev-parse', 'HEAD') };
}

test('sul ramo di prova: rosso senza il lavoro e verde con; il caso verde anche senza esce segnalato', () => {
  const { root, base, head } = ramoDiProva();
  try {
    assert.deepEqual(testNuoviDelRamo(root, base, head), [{ file: 'tests/unit/somma.test.mjs', tipo: 'unit', casi: ['somma due numeri', 'somma col neutro'] }]);
    const p = provaTestNuovi({ root, base, head });
    assert.deepEqual(p.casi, [
      { file: 'tests/unit/somma.test.mjs', caso: 'somma due numeri', senza: 'rosso', con: 'verde' },
      { file: 'tests/unit/somma.test.mjs', caso: 'somma col neutro', senza: 'verde', con: 'verde' },
    ]);
    assert.equal(p.verdiSenza, 1);
    assert.equal(p.nonVerdiCon, 0);
    assert.match(testoDellaProva(p), /somma col neutro: senza verde, con verde {2}VERDE ANCHE SENZA IL LAVORO/);
    assert.doesNotMatch(testoDellaProva(p), /somma due numeri.*VERDE ANCHE/);
    assert.equal(execFileSync('git', ['worktree', 'list'], { cwd: root, encoding: 'utf8' }).trim().split('\n').length, 1, 'le copie si tolgono');
  } finally { togliCartella(root); }
});

// #4550: una prova lunga fermata a metà ripartiva da zero, e un commit di codice la faceva rifare tutta.
test('una prova fermata a metà riprende da dove era; un commit di codice fa rifare solo i giri col lavoro', () => {
  const { root, base } = ramoDiProva();
  const g = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
  const giri = [];
  const corri = (dir, voce, o) => {
    giri.push(`${readFileSync(join(dir, 'src', 'somma.mjs'), 'utf8').includes('a - b') ? 'senza' : 'con'} ${voce.file.split('/').pop()}`);
    return corriFile(dir, voce, o);
  };
  const prova = (head, scaduto) => { giri.length = 0; return provaTestNuovi({ root, base, head, corri, memoria: memoriaDeiGiri(root), scaduto }); };
  try {
    writeFileSync(join(root, 'tests', 'unit', 'zeta.test.mjs'), "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { somma } from '../../src/somma.mjs';\ntest('zeta somma', () => { assert.equal(somma(1, 1), 2); });\n");
    g('add', '-A'); g('commit', '-qm', 'zeta');
    const head = g('rev-parse', 'HEAD');
    const meta = prova(head, () => giri.length >= 3);
    assert.deepEqual(giri, ['senza somma.test.mjs', 'con somma.test.mjs', 'senza zeta.test.mjs']);
    assert.deepEqual(meta.nonProvati, ['tests/unit/zeta.test.mjs']);
    assert.equal(meta.casi.length, 2);
    assert.match(testoDellaProva(meta), /File non provati \(1\).*tests\/unit\/zeta\.test\.mjs/);
    const intera = prova(head);
    assert.deepEqual(giri, ['con zeta.test.mjs']);
    assert.equal(intera.nonProvati, undefined);
    assert.deepEqual(intera.casi.map((c) => [c.caso, c.senza, c.con]), [
      ['somma due numeri', 'rosso', 'verde'], ['somma col neutro', 'verde', 'verde'], ['zeta somma', 'rosso', 'verde'],
    ]);
    writeFileSync(join(root, 'src', 'somma.mjs'), 'export const somma = () => 0;\n');
    g('add', '-A'); g('commit', '-qm', 'codice rotto');
    const rotta = prova(g('rev-parse', 'HEAD'));
    assert.deepEqual(giri, ['con somma.test.mjs', 'con zeta.test.mjs']);
    assert.equal(rotta.nonVerdiCon, 3, 'col codice nuovo l\'esito è quello nuovo, non quello ricordato');
  } finally { togliCartella(root); }
});

// #4550: con la sessione che si spegne la consegna parte coi file indietro dichiarati; con altro tempo la prova si finisce.
test('la consegna con la prova a metà: parte se la sessione finisce, altrimenti chiede di rilanciare', () => {
  const { root } = ramoDiProva();
  const nonProvati = ['tests/unit/somma.test.mjs'];
  const consegna = (aMeta) => leggiConsegna(fileConsegna(), root, { percorsi: [], log: () => {}, prova: { versione: 1, aMeta, app: { casi: [], nonProvati } } });
  try {
    const fine = consegna('sessione');
    assert.equal(fine.ok, true, fine.errore);
    assert.deepEqual(fine.consegna.provaTest.app.nonProvati, nonProvati);
    assert.match(consegna('lancio').errore, /Rilancia lo stesso comando/);
    execFileSync('git', ['update-ref', 'refs/remotes/origin/main', 'main'], { cwd: root });
    const e = provaDelRamo(root, { log: () => {}, tetto: { minuti: 1e-9, perSessione: true } });
    assert.equal(e.aMeta, 'sessione');
    assert.deepEqual(e.app.nonProvati, nonProvati);
    assert.equal(esitoSalvato(root), null, 'una prova a metà non passa per finita');
  } finally { togliCartella(root); }
});

// #2946: un lavoro tutto sotto tests/ (la correzione nel pilota delle prove) usciva «verde anche senza il lavoro», perché
// la copia senza prendeva dalla punta anche il pilota corretto.
test('il lavoro in un modulo di prova: senza il lavoro il modulo è quello di main, e il caso esce rosso', () => {
  const { root, base } = ramoDiProva();
  const g = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
  const scrivi = (f, t) => { mkdirSync(join(root, f, '..'), { recursive: true }); writeFileSync(join(root, f), t); };
  try {
    scrivi('tests/agent/pilota.mjs', 'export const pronta = () => false;\n');
    scrivi('tests/helpers/conta.mjs', 'export const uno = 1;\n');
    g('add', '-A'); g('commit', '-qm', 'pilota rotto');
    const base2 = g('rev-parse', 'HEAD');
    scrivi('tests/agent/pilota.mjs', 'export const pronta = () => true;\n');
    scrivi('tests/helpers/conta.mjs', 'export const uno = 1;\nexport const due = 2;\n');
    scrivi('tests/unit/pilota.test.mjs', [
      "import { test } from 'node:test';",
      "import assert from 'node:assert/strict';",
      "import { pronta } from '../agent/pilota.mjs';",
      "import { uno } from '../helpers/conta.mjs';",
      "test('il pilota vede la pagina pronta', () => { assert.equal(pronta(), true); });",
      "test('un caso che non prova il pilota', () => { assert.equal(uno, 1); });",
      '',
    ].join('\n'));
    g('add', '-A'); g('commit', '-qm', 'pilota corretto');
    const head = g('rev-parse', 'HEAD');
    const righe = [];
    const p = provaTestNuovi({ root, base: base2, head, log: (s) => righe.push(s) });
    assert.deepEqual(p.moduli, ['tests/agent/pilota.mjs', 'tests/helpers/conta.mjs']);
    assert.deepEqual(p.casi, [
      { file: 'tests/unit/pilota.test.mjs', caso: 'il pilota vede la pagina pronta', senza: 'rosso', con: 'verde', coiModuliDelRamo: 'verde' },
      { file: 'tests/unit/pilota.test.mjs', caso: 'un caso che non prova il pilota', senza: 'verde', con: 'verde', coiModuliDiMain: 'verde' },
    ]);
    assert.equal(p.verdiSenza, 1);
    const t = testoDellaProva(p);
    assert.match(t, /Moduli di prova cambiati dal ramo, contati come lavoro dove il caso era verde senza: tests\/agent\/pilota\.mjs, tests\/helpers\/conta\.mjs/);
    assert.match(t, /il pilota vede la pagina pronta: senza rosso coi moduli di prova di main \(verde con quelli del ramo\), con verde$/m);
    assert.match(t, /un caso che non prova il pilota: senza verde anche coi moduli di prova di main, con verde {2}VERDE ANCHE SENZA IL LAVORO/);
    assert.ok(righe.some((r) => /riprovo coi moduli di prova di main/.test(r)));
    assert.equal(execFileSync('git', ['worktree', 'list'], { cwd: root, encoding: 'utf8' }).trim().split('\n').length, 1, 'le copie si tolgono, la terza compresa');
    // Un lavoro nel codice dell'app che aggiunge anche moduli di prova: il caso rosso per il codice non si riprova.
    const q = provaTestNuovi({ root, base, head: base2 });
    assert.deepEqual(q.casi.map((c) => [c.caso, c.senza, c.con, c.coiModuliDelRamo, c.coiModuliDiMain]), [
      ['somma due numeri', 'rosso', 'verde', undefined, undefined],
      ['somma col neutro', 'verde', 'verde', undefined, 'verde'],
    ]);
  } finally { togliCartella(root); }
});

test('un caso verde senza il lavoro e riprovato con un errore resta verde e segnalato, con l\'errore accanto', () => {
  assert.deepEqual(esitoCoiModuli({ caso: 'x', senza: 'verde', con: 'verde' }, 'errore'), { caso: 'x', senza: 'verde', con: 'verde', coiModuliDiMain: 'errore' });
  assert.deepEqual(esitoCoiModuli({ caso: 'x', senza: 'rosso', con: 'verde' }, 'verde'), { caso: 'x', senza: 'rosso', con: 'verde' });
  const p = { casi: [{ file: 'tests/unit/a.test.mjs', caso: 'x', senza: 'verde', con: 'verde', coiModuliDiMain: 'errore' }], moduli: ['tests/agent/driver.mjs'], verdiSenza: 1, nonVerdiCon: 0 };
  assert.match(testoDellaProva(p), /x: senza verde \(coi moduli di prova di main: errore\), con verde {2}VERDE ANCHE SENZA IL LAVORO/);
});

test('un ramo senza prove nuove lo dice, non inventa casi', () => {
  const { root, base } = ramoDiProva();
  try {
    const p = provaTestNuovi({ root, base, head: base });
    assert.deepEqual(p.casi, []);
    assert.match(testoDellaProva(p), /nessun caso di prova nuovo o cambiato/);
  } finally { togliCartella(root); }
});

// Il perché di un caso «non trovato» sta nell'uscita di Playwright e negli errori del suo rapporto: il cancello di
// Windows ne stampa solo il messaggio dell'asserzione, e tre correzioni sono andate alla cieca (#2505).
function conUscita() {
  const uscite = [];
  const corri = (dir, voce, o) => corriFile(dir, voce, { ...o, lancia: (cmd, args, opz) => {
    const r = spawnSync(cmd, args, opz);
    let errori = '';
    try {
      const json = JSON.parse(readFileSync(opz.env.PLAYWRIGHT_JSON_OUTPUT_FILE, 'utf8'));
      errori = (json.errors || []).map((e) => String(e.message || e.value || '').split('\n').slice(0, 6).join(' | ')).join(' || ');
    } catch (_) { /* senza rapporto restano stdout e stderr */ }
    const coda = (t) => String(t || '').trim().split(/\r?\n/).slice(-12).join(' | ');
    uscite.push(`${dir} [${cmd} ${args.join(' ')}] esce ${r.status}; errori del rapporto: ${errori || 'nessuno'}; stderr: ${coda(r.stderr)}; stdout: ${coda(r.stdout)}`);
    return r;
  } });
  return { corri, uscita: () => uscite.join('\n') };
}

test('uno spec Playwright nuovo: lanciato davvero nelle due copie, rosso senza il lavoro e verde con', () => {
  const { root, base } = ramoDiProva();
  const g = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
  const { corri, uscita } = conUscita();
  try {
    symlinkSync(MODULI, join(root, 'node_modules'), 'junction');
    writeFileSync(join(root, '.gitignore'), 'node_modules\n');
    mkdirSync(join(root, 'tests'), { recursive: true });
    writeFileSync(join(root, 'tests', 'somma.spec.mjs'), [
      "import { test, expect } from '@playwright/test';",
      "import { somma } from '../src/somma.mjs';",
      "test('la somma nello spec', () => { expect(somma(2, 3)).toBe(5); });",
      '',
    ].join('\n'));
    g('add', '-A'); g('commit', '-qm', 'spec');
    const p = provaTestNuovi({ root, base, head: g('rev-parse', 'HEAD'), corri });
    assert.deepEqual(p.casi.find((c) => c.file === 'tests/somma.spec.mjs'), { file: 'tests/somma.spec.mjs', caso: 'la somma nello spec', senza: 'rosso', con: 'verde' }, uscita());
  } finally { togliCartella(root); }
});

// Su Windows la junction delle dipendenze si risolve in modo diverso da Linux: qui lo stesso si ottiene con lo spec che
// non risolve i collegamenti, e senza un percorso unico per CLI e spec i casi non si trovano.
test('uno spec Playwright nuovo si trova anche dove lo spec non risolve il collegamento delle dipendenze', () => {
  const { root, base } = ramoDiProva();
  const g = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
  const prima = process.env.NODE_OPTIONS;
  const { corri, uscita } = conUscita();
  try {
    symlinkSync(MODULI, join(root, 'node_modules'), 'junction');
    writeFileSync(join(root, '.gitignore'), 'node_modules\n');
    writeFileSync(join(root, 'tests', 'somma.spec.mjs'), [
      "import { test, expect } from '@playwright/test';",
      "import { somma } from '../src/somma.mjs';",
      "test('la somma nello spec', () => { expect(somma(2, 3)).toBe(5); });",
      '',
    ].join('\n'));
    g('add', '-A'); g('commit', '-qm', 'spec');
    process.env.NODE_OPTIONS = `${prima || ''} --preserve-symlinks`.trim();
    const p = provaTestNuovi({ root, base, head: g('rev-parse', 'HEAD'), corri });
    assert.deepEqual(p.casi.find((c) => c.file === 'tests/somma.spec.mjs'), { file: 'tests/somma.spec.mjs', caso: 'la somma nello spec', senza: 'rosso', con: 'verde' }, uscita());
  } finally {
    if (prima === undefined) delete process.env.NODE_OPTIONS; else process.env.NODE_OPTIONS = prima;
    togliCartella(root);
  }
});

// #2505.15: un worktree locale e la copia del controllo di fine lavoro hanno le dipendenze nella cartella sopra il repo;
// le due copie della prova devono trovarle come node, risalendo, o ogni caso che le usa esce «non trovato» col lavoro.
function ramoConDipendenzeSopra() {
  const padre = cartellaTemporanea('filo-prova-nuovi-sopra-');
  const root = join(padre, 'repo');
  mkdirSync(root);
  const g = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
  const scrivi = (f, t) => { mkdirSync(join(root, f, '..'), { recursive: true }); writeFileSync(join(root, f), t); };
  g('init', '-q', '-b', 'main');
  g('config', 'user.email', 'prova@example.invalid');
  g('config', 'user.name', 'prova');
  g('config', 'core.hooksPath', join(root, '.git', 'nessun-gancio'));
  scrivi('src/somma.mjs', 'export const somma = (a, b) => a - b;\n');
  g('add', '-A'); g('commit', '-qm', 'base');
  const base = g('rev-parse', 'HEAD');
  g('checkout', '-qb', 'lavoro');
  scrivi('src/somma.mjs', 'export const somma = (a, b) => a + b;\n');
  return { padre, root, base, g, scrivi };
}

test('dipendenze nella cartella sopra il repo: un unit che usa un pacchetto esce rosso senza il lavoro e verde con', () => {
  const { padre, root, base, g, scrivi } = ramoConDipendenzeSopra();
  try {
    mkdirSync(join(padre, 'node_modules', 'pacchetto-finto'), { recursive: true });
    writeFileSync(join(padre, 'node_modules', 'pacchetto-finto', 'package.json'), '{ "name": "pacchetto-finto", "main": "index.js" }\n');
    writeFileSync(join(padre, 'node_modules', 'pacchetto-finto', 'index.js'), 'module.exports = { cinque: 5 };\n');
    scrivi('tests/unit/somma.test.mjs', [
      "import { test } from 'node:test';",
      "import assert from 'node:assert/strict';",
      "import finto from 'pacchetto-finto';",
      "import { somma } from '../../src/somma.mjs';",
      "test('la somma col pacchetto', () => { assert.equal(somma(2, 3), finto.cinque); });",
      '',
    ].join('\n'));
    g('add', '-A'); g('commit', '-qm', 'lavoro');
    assert.equal(cartellaDelleDipendenze(root, 'node_modules'), join(padre, 'node_modules'));
    const p = provaTestNuovi({ root, base, head: g('rev-parse', 'HEAD') });
    assert.deepEqual(p.casi, [{ file: 'tests/unit/somma.test.mjs', caso: 'la somma col pacchetto', senza: 'rosso', con: 'verde' }]);
  } finally { togliCartella(padre); }
});

test('dipendenze nella cartella sopra il repo: uno spec Playwright nuovo esce rosso senza il lavoro e verde con', () => {
  const { padre, root, base, g, scrivi } = ramoConDipendenzeSopra();
  const { corri, uscita } = conUscita();
  try {
    symlinkSync(MODULI, join(padre, 'node_modules'), 'junction');
    scrivi('tests/somma.spec.mjs', [
      "import { test, expect } from '@playwright/test';",
      "import { somma } from '../src/somma.mjs';",
      "test('la somma nello spec', () => { expect(somma(2, 3)).toBe(5); });",
      '',
    ].join('\n'));
    g('add', '-A'); g('commit', '-qm', 'lavoro');
    const p = provaTestNuovi({ root, base, head: g('rev-parse', 'HEAD'), corri });
    assert.deepEqual(p.casi, [{ file: 'tests/somma.spec.mjs', caso: 'la somma nello spec', senza: 'rosso', con: 'verde' }], uscita());
  } finally { togliCartella(padre); }
});

test('le dipendenze del server si cercano risalendo da functions, e vince la più vicina', () => {
  const padre = cartellaTemporanea('filo-prova-nuovi-cerca-');
  try {
    mkdirSync(join(padre, 'repo', 'functions'), { recursive: true });
    mkdirSync(join(padre, 'node_modules'));
    assert.equal(cartellaDelleDipendenze(join(padre, 'repo'), 'functions/node_modules'), join(padre, 'node_modules'));
    mkdirSync(join(padre, 'repo', 'node_modules'));
    assert.equal(cartellaDelleDipendenze(join(padre, 'repo'), 'functions/node_modules'), join(padre, 'repo', 'node_modules'));
    mkdirSync(join(padre, 'repo', 'functions', 'node_modules'));
    assert.equal(cartellaDelleDipendenze(join(padre, 'repo'), 'functions/node_modules'), join(padre, 'repo', 'functions', 'node_modules'));
  } finally { togliCartella(padre); }
});

test('la copia nasce nella forma lunga del percorso: con la temporanea corta di Windows Playwright non trova i casi', () => {
  const { root, base } = ramoDiProva();
  const copia = apriCopia(root, base);
  try {
    assert.equal(copia.dir, realpathSync.native(copia.dir));
  } finally { copia.chiudi(); togliCartella(root); }
});

test('uno spec che non parte esce «errore», non un rosso senza il lavoro che sembra quello atteso', () => {
  const voce = { file: 'tests/x.spec.mjs', tipo: 'spec', casi: ['x'] };
  const muto = () => ({ status: 1, stdout: '', stderr: 'Error: Cannot find module @playwright/test' });
  const s = corriFile(cartellaTemporanea('filo-prova-muta-'), voce, { lancia: muto, prepara: (cmd, args) => ({ ok: true, cmd, args }) });
  assert.equal(s.partito, false);
  assert.match(s.errore, /non ha scritto il rapporto.*Cannot find module/);
  assert.deepEqual(esitoDelCaso('x', s, s), { senza: 'errore', con: 'errore' });
  const n = corriFile(cartellaTemporanea('filo-prova-muta-'), { ...voce, tipo: 'unit' }, { lancia: () => ({ error: Object.assign(new Error('x'), { code: 'ENOENT' }) }) });
  assert.match(n.errore, /node non parte \(ENOENT\)/);
});

test('l\'esito salvato: ripreso per la stessa punta e dopo la sola riga delle novità o un .md; rifatto dopo del codice', () => {
  const { root } = ramoDiProva();
  const g = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
  const vecchio = process.env.FILO_SERVER_CLONE;
  process.env.FILO_SERVER_CLONE = join(root, 'nessun-server');
  try {
    g('update-ref', 'refs/remotes/origin/main', 'main');
    const e = provaDelRamo(root, { log: () => {} });
    assert.equal(e.app.casi.length, 2);
    assert.equal(e.server, undefined);
    assert.ok(esitoSalvato(root), 'stessa punta: si riprende');
    mkdirSync(join(root, 'src', 'shared'), { recursive: true });
    writeFileSync(join(root, 'src', 'shared', 'patchNotes.js'), '// novità\n');
    writeFileSync(join(root, 'NOTE.md'), 'note\n');
    g('add', '-A'); g('commit', '-qm', 'novità');
    assert.ok(esitoSalvato(root), 'solo testi dopo la prova: si riprende');
    writeFileSync(join(root, 'src', 'somma.mjs'), 'export const somma = (a, b) => b + a;\n');
    g('add', '-A'); g('commit', '-qm', 'codice');
    assert.equal(esitoSalvato(root), null, 'codice dopo la prova: si rifà');
  } finally {
    if (vecchio === undefined) delete process.env.FILO_SERVER_CLONE; else process.env.FILO_SERVER_CLONE = vecchio;
    togliCartella(root);
  }
});

test('in un lavoro server la prova rifatta dopo un commit di codice tiene la parte del server', () => {
  const app = ramoDiProva();
  const srv = ramoDiProva();
  const ga = (...a) => execFileSync('git', a, { cwd: app.root, encoding: 'utf8' }).trim();
  const gs = (...a) => execFileSync('git', a, { cwd: srv.root, encoding: 'utf8' }).trim();
  try {
    ga('update-ref', 'refs/remotes/origin/main', 'main');
    gs('update-ref', 'refs/remotes/origin/main', 'main');
    mkdirSync(join(srv.root, 'functions', 'test'), { recursive: true });
    writeFileSync(join(srv.root, 'functions', 'package.json'), '{ "name": "f", "private": true }\n');
    writeFileSync(join(srv.root, 'functions', 'test', 'somma.test.js'), "const { test } = require('node:test');\nconst assert = require('node:assert/strict');\ntest('due più tre nel server', async () => { const { somma } = await import('../../src/somma.mjs'); assert.equal(somma(2, 3), 5); });\n");
    gs('add', '-A'); gs('commit', '-qm', 'prova del server');
    const prima = provaDelRamo(app.root, { server: srv.root, log: () => {} });
    assert.equal(prima.server.casi.length, 1);
    writeFileSync(join(app.root, 'src', 'somma.mjs'), 'export const somma = (a, b) => b + a;\n');
    ga('add', '-A'); ga('commit', '-qm', 'codice');
    assert.equal(esitoSalvato(app.root), null);
    const dopo = provaDelRamo(app.root, { server: cloneDellUltimaProva(app.root), log: () => {} });
    assert.deepEqual(dopo.server.casi.map((c) => [c.caso, c.senza, c.con]), [['due più tre nel server', 'rosso', 'verde']]);
  } finally { togliCartella(app.root); togliCartella(srv.root); }
});

// #2505.1: un .md che un file provato legge (la sentinella dei criteri) cambia l'esito; la prova di prima non vale più.
test('l\'esito salvato non si riprende dopo un .md che un test della prova nomina; dopo un altro .md sì', () => {
  const { root } = ramoDiProva();
  const g = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
  const vecchio = process.env.FILO_SERVER_CLONE;
  process.env.FILO_SERVER_CLONE = join(root, 'nessun-server');
  try {
    g('update-ref', 'refs/remotes/origin/main', 'main');
    writeFileSync(join(root, 'REGOLE.md'), 'uno\n');
    writeFileSync(join(root, 'ALTRO.md'), 'altro\n');
    writeFileSync(join(root, 'tests', 'unit', 'regole.test.mjs'), "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { readFileSync } from 'node:fs';\ntest('le regole dicono uno', () => { assert.match(readFileSync(new URL('../../REGOLE.md', import.meta.url), 'utf8'), /uno/); });\n");
    g('add', '-A'); g('commit', '-qm', 'regole');
    provaDelRamo(root, { log: () => {} });
    writeFileSync(join(root, 'ALTRO.md'), 'altro cambiato\n');
    g('add', '-A'); g('commit', '-qm', 'altro');
    assert.ok(esitoSalvato(root), 'un .md che nessuna prova nomina: si riprende');
    writeFileSync(join(root, 'REGOLE.md'), 'due\n');
    g('add', '-A'); g('commit', '-qm', 'regole cambiate');
    assert.equal(esitoSalvato(root), null, 'il .md che la prova legge: si rifà');
  } finally {
    if (vecchio === undefined) delete process.env.FILO_SERVER_CLONE; else process.env.FILO_SERVER_CLONE = vecchio;
    togliCartella(root);
  }
});

// #3157: le prove del server che leggono il checkout di Filo si saltano senza FILO_PUBLIC_REPO; la prova glielo passa.
test('in un lavoro server le prove del server ricevono il checkout dell\'app in FILO_PUBLIC_REPO', () => {
  const app = ramoDiProva();
  const srv = ramoDiProva();
  const ga = (...a) => execFileSync('git', a, { cwd: app.root, encoding: 'utf8' }).trim();
  const gs = (...a) => execFileSync('git', a, { cwd: srv.root, encoding: 'utf8' }).trim();
  const vecchio = process.env.FILO_PUBLIC_REPO;
  delete process.env.FILO_PUBLIC_REPO;
  try {
    ga('update-ref', 'refs/remotes/origin/main', 'main');
    gs('checkout', '-q', 'main');
    mkdirSync(join(srv.root, 'functions', 'src'), { recursive: true });
    mkdirSync(join(srv.root, 'functions', 'test'), { recursive: true });
    writeFileSync(join(srv.root, 'functions', 'package.json'), '{ "name": "f", "private": true }\n');
    writeFileSync(join(srv.root, 'functions', 'src', 'filo.js'), "module.exports = () => false;\n");
    gs('add', '-A'); gs('commit', '-qm', 'base del server');
    gs('update-ref', 'refs/remotes/origin/main', 'main');
    gs('checkout', '-q', 'lavoro');
    gs('merge', '-q', 'main', '-m', 'main');
    writeFileSync(join(srv.root, 'functions', 'src', 'filo.js'), "const { existsSync } = require('node:fs');\nconst { join } = require('node:path');\nmodule.exports = (repo) => existsSync(join(repo, 'src', 'somma.mjs'));\n");
    writeFileSync(join(srv.root, 'functions', 'test', 'filo.test.js'), "const { test } = require('node:test');\nconst assert = require('node:assert/strict');\ntest('vede il sorgente di Filo', { skip: !process.env.FILO_PUBLIC_REPO && 'senza FILO_PUBLIC_REPO' }, () => { assert.equal(require('../src/filo')(process.env.FILO_PUBLIC_REPO), true); });\n");
    gs('add', '-A'); gs('commit', '-qm', 'il server legge Filo');
    const e = provaDelRamo(app.root, { server: srv.root, log: () => {} });
    assert.deepEqual(e.server.casi.map((c) => [c.caso, c.senza, c.con]), [['vede il sorgente di Filo', 'rosso', 'verde']]);
  } finally {
    if (vecchio === undefined) delete process.env.FILO_PUBLIC_REPO; else process.env.FILO_PUBLIC_REPO = vecchio;
    togliCartella(app.root); togliCartella(srv.root);
  }
});

test('i rapporti: TAP di node --test e JSON di Playwright, saltati esclusi', () => {
  const tap = ['ok 1 - uno', 'not ok 2 - due', 'ok 3 - tre # SKIP manca', '    not ok 1 - dentro'].join('\n');
  assert.deepEqual([...esitiDaTap(tap)], [['uno', 'verde'], ['due', 'rosso'], ['dentro', 'rosso']]);
  const pw = { suites: [{ specs: [{ title: 'a', tests: [{ status: 'expected' }] }], suites: [{ specs: [{ title: 'b', tests: [{ status: 'unexpected' }] }, { title: 'c', tests: [{ status: 'skipped' }] }] }] }] };
  assert.deepEqual([...esitiDaPlaywright(pw)], [['a', 'verde'], ['b', 'rosso']]);
});
