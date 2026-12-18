// I rossi degli unit su Windows letti dalla cloud col loro perché (#1429.2): dal registro TAP alle annotazioni di GitHub e
// al feedback su main, con nome, file:riga, errore, atteso e arrivato. Le regole stanno in scripts/rossi-unit.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { leggiWorkflow } from '../helpers/workflowInVigore.mjs';
import { annotazioni } from '../../scripts/annotazioni-github.mjs';
import { rossiDelRegistro, righeDeiRossi, dovePerLaRiga, rigaRossaDelLanciatore, MAX_ERRORE } from '../../scripts/rossi-unit.mjs';
import { chiaviDelRegistroUnit } from '../../scripts/build-alarm.mjs';
import { REPO_ROOT, testoFermo, testoFileChiusi, testoFileFiniti, testoRunnerAppeso } from '../../scripts/run-unit-tests.mjs';

const RADICE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CLI = join(RADICE, 'scripts', 'rossi-unit.mjs');

// Un registro come lo scrive il lanciatore su Windows: TAP di node, coi percorsi del runner.
const REGISTRO = [
  'TAP version 13',
  '# Subtest: percorsi',
  '    # Subtest: la cartella dei dati sta sotto la home',
  '    not ok 1 - la cartella dei dati sta sotto la home',
  '      ---',
  '      duration_ms: 1.8',
  "      type: 'test'",
  "      location: 'D:\\a\\Filo\\Filo\\tests\\unit\\percorsiDati.test.mjs:12:3'",
  "      failureType: 'testCodeFailure'",
  '      error: |-',
  '        Expected values to be strictly equal:',
  '        + actual - expected',
  '        ',
  "        + 'C:\\\\Users\\\\agenti AI\\\\dati'",
  "        - 'C:/Users/agenti AI/dati'",
  '        ',
  "      code: 'ERR_ASSERTION'",
  "      name: 'AssertionError'",
  "      expected: 'C:/Users/agenti AI/dati'",
  "      actual: 'C:\\\\Users\\\\agenti AI\\\\dati'",
  "      operator: 'strictEqual'",
  '      stack: |-',
  '        TestContext.<anonymous> (file:///D:/a/Filo/Filo/tests/unit/percorsiDati.test.mjs:13:12)',
  '      ...',
  '    # Subtest: da fare',
  '    not ok 2 - da fare # TODO',
  '      ---',
  "      type: 'test'",
  '      ...',
  '    1..2',
  'not ok 1 - percorsi',
  '  ---',
  "  type: 'suite'",
  "  location: 'D:\\a\\Filo\\Filo\\tests\\unit\\percorsiDati.test.mjs:4:1'",
  "  failureType: 'subtestsFailed'",
  "  error: '1 subtest failed'",
  '  ...',
  '# Subtest: un \\# nel nome',
  'not ok 2 - un \\# nel nome',
  '  ---',
  "  location: 'D:\\a\\Filo\\Filo\\tests\\unit\\altro.test.mjs:30:1'",
  "  failureType: 'testCodeFailure'",
  "  error: 'name: sembra una chiave ma è il messaggio'",
  '  ...',
  'ok 3 - verde',
  '# fail 2',
  '',
  '[test:unit] ROSSO: tests/unit/appeso.test.mjs non è andato avanti per 21 minuti ed è stato chiuso; gli altri file sono andati avanti.',
  '[test:unit] ROSSO: gruppo 2 di 3.',
].join('\r\n');

test('da un registro di Windows: ogni caso rosso con nome, file:riga, errore, atteso e arrivato; non i genitori, non i da fare', () => {
  const rossi = rossiDelRegistro(REGISTRO);
  assert.equal(rossi.length, 3, JSON.stringify(rossi, null, 1));
  assert.deepEqual(rossi[0], {
    nome: 'la cartella dei dati sta sotto la home',
    dove: 'tests/unit/percorsiDati.test.mjs:12:3',
    errore: "Expected values to be strictly equal:\n+ actual - expected\n\n+ 'C:\\\\Users\\\\agenti AI\\\\dati'\n- 'C:/Users/agenti AI/dati'",
    atteso: "'C:/Users/agenti AI/dati'",
    arrivato: "'C:\\\\Users\\\\agenti AI\\\\dati'",
  });
  assert.equal(rossi[1].nome, 'un # nel nome');
  assert.equal(rossi[1].errore, 'name: sembra una chiave ma è il messaggio');
  assert.equal(rossi[1].atteso, null);
  assert.match(rossi[2].lanciatore, /appeso\.test\.mjs non è andato avanti per 21 minuti/, 'un appeso compare col suo nome e il suo tempo');
  assert.equal(dovePerLaRiga('/home/runner/work/Filo/Filo/tests/unit/x.test.mjs:1:1'), 'tests/unit/x.test.mjs:1:1');
});

test('le annotazioni dei rossi portano nome, file e la riga d\'errore con il percorso a barre rovesciate', () => {
  const [cmd] = annotazioni(righeDeiRossi(REGISTRO), 'Unit rossi su Windows');
  const messaggio = cmd.slice(cmd.indexOf('::', 2) + 2).replace(/%0A/g, '\n').replace(/%0D/g, '\r').replace(/%25/g, '%');
  const [prima] = messaggio.split('\n');
  assert.match(prima, /^✖ tests\/unit\/percorsiDati\.test\.mjs:12:3 {2}la cartella dei dati sta sotto la home — errore: Expected values/);
  assert.ok(prima.includes("+ 'C:\\\\Users\\\\agenti AI\\\\dati'"), prima);
  assert.ok(prima.includes("atteso: 'C:/Users/agenti AI/dati' — arrivato: 'C:\\\\Users\\\\agenti AI\\\\dati'"), prima);
  assert.match(messaggio, /tests\/unit\/appeso\.test\.mjs non è andato avanti/);
  assert.doesNotMatch(messaggio, /gruppo 2 di 3/, 'il verdetto della corsa non è un rosso');
});

test('un errore lungo si accorcia dicendolo, e col tetto del feedback il taglio dice quanti rossi mancano', () => {
  const lungo = REGISTRO.replace("'name: sembra una chiave ma è il messaggio'", `'${'x'.repeat(MAX_ERRORE * 3)}'`);
  const riga = righeDeiRossi(lungo)[1];
  assert.match(riga, /x … \(accorciato: intero nel registro\)$/);
  assert.ok(riga.length < MAX_ERRORE + 200);
  const oggetto = righeDeiRossi([
    'not ok 1 - un oggetto', '  ---', "  location: '/w/tests/unit/o.test.mjs:5:1'", "  error: 'diversi'", '  expected:', '  actual:',
    "    0: 'uno'", "    1: 'due'", '  stack: |-', '    x', '  ...',
  ].join('\n'));
  assert.deepEqual(oggetto, ["✖ tests/unit/o.test.mjs:5:1  un oggetto — errore: diversi — arrivato: 0: 'uno' ⏎ 1: 'due'"],
    'un valore su più righe resta nella riga del suo rosso; uno vuoto non si scrive');
  const corte = righeDeiRossi(REGISTRO, { maxCaratteri: 50 });
  assert.equal(corte.length, 2, 'il primo c\'è sempre, poi il taglio');
  assert.equal(corte[1], '… elenco tagliato: altri 2 rossi stanno nel registro degli unit');
});

test('da riga di comando, come la usano i workflow: righe, conto, e niente registro niente rossi', () => {
  const dir = cartellaTemporanea('rossi-unit-');
  try {
    const f = join(dir, 'unit.log');
    writeFileSync(f, REGISTRO);
    const r = spawnSync(process.execPath, [CLI, f], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim().split('\n').length, 3);
    assert.equal(spawnSync(process.execPath, [CLI, f, '--conta'], { encoding: 'utf8' }).stdout.trim(), '3');
    assert.equal(spawnSync(process.execPath, [CLI, join(dir, 'manca.log')], { encoding: 'utf8' }).stdout, '');
    assert.equal(spawnSync(process.execPath, [CLI, join(dir, 'manca.log'), '--conta'], { encoding: 'utf8' }).stdout.trim(), '0');
  } finally {
    togliCartella(dir);
  }
});

test('ogni riga rossa del lanciatore, come la scrivono i suoi testi, arriva fra i rossi col file che nomina', () => {
  const f = (n) => join(REPO_ROOT, 'tests', 'unit', `${n}.test.mjs`);
  const r = (n) => `tests/unit/${n}.test.mjs`;
  const casi = [
    [testoFileChiusi([f('chiuso')], 21 * 60 * 1000, REPO_ROOT, { fermi: { [f('chiuso')]: 47 * 60 * 1000 } }), [[r('chiuso')]]],
    [testoFermo([f('fermo'), f('insieme1'), f('insieme2')], 20 * 60 * 1000, REPO_ROOT, { fermi: { [f('insieme1')]: 3000 } }),
      [[r('fermo')], [r('insieme1'), r('insieme2')]]],
    [testoFermo([], 20 * 60 * 1000, REPO_ROOT), [[]]],
    [testoFileFiniti([f('finito')], { [f('finito')]: 60_000 }, REPO_ROOT, { [f('finito')]: ['123 node -e x'] }), [[r('finito')]]],
    [testoRunnerAppeso([f('incorso1'), f('incorso2')], 60_000, REPO_ROOT), [[r('incorso1'), r('incorso2')]]],
    [testoRunnerAppeso([], 60_000, REPO_ROOT), [[]]],
  ];
  for (const [testo, attesi] of casi) {
    const righe = testo.split('\n');
    assert.equal(righe.length, attesi.length, testo);
    righe.forEach((riga, i) => assert.deepEqual(rigaRossaDelLanciatore(riga)?.file, attesi[i], riga));
    const rossi = rossiDelRegistro(['TAP version 13', 'not ok 1 - qualcosa', ...righe, '[test:unit] ROSSO: gruppo 1 di 2.'].join('\r\n'));
    assert.deepEqual(rossi.filter((x) => x.lanciatore).map((x) => x.lanciatore), righe, 'nell\'annotazione, intere e senza il verdetto');
  }
});

test('il file scritto accanto al rosso è quello della chiave con cui il feedback su main lo riconosce', () => {
  // Reale: la cartella corrente del figlio la dice così (su Mac /private/var).
  const radice = realpathSync(cartellaTemporanea('rossi-unit-radice-'));
  try {
    const registro = ['TAP version 13',
      'not ok 1 - annidato', '  ---', `  location: '${join(radice, 'tests', 'unit', 'dati', 'tests', 'x.test.mjs')}:3:1'`, "  error: 'no'", '  ...',
      'not ok 2 - fuori', '  ---', "  location: 'D:\\a\\altro\\tests\\unit\\y.test.mjs:5:2'", "  error: 'no'", '  ...',
    ].join('\n');
    const chiavi = chiaviDelRegistroUnit(registro, radice).map((k) => k.replace(/^unit:/, ''));
    const dove = rossiDelRegistro(registro, { radice }).map((x) => x.dove.replace(/(:\d+){1,2}$/, ''));
    assert.deepEqual(dove, chiavi);
    assert.equal(dove[0], 'tests/unit/dati/tests/x.test.mjs', 'dalla radice, non dall\'ultima cartella tests');
    // Da riga di comando i due leggono la radice dalla cartella da cui li lancia il workflow.
    const log = join(radice, 'unit.log');
    writeFileSync(log, registro);
    const uscita = spawnSync(process.execPath, [CLI, log], { encoding: 'utf8', cwd: radice }).stdout;
    assert.match(uscita, /^✖ tests\/unit\/dati\/tests\/x\.test\.mjs:3:1 {2}annidato/m, uscita);
  } finally {
    togliCartella(radice);
  }
});

test('i workflow leggono i rossi degli unit dallo script, non da un filtro che butta via i messaggi', () => {
  for (const wf of ['importanti.yml', 'release.yml']) {
    const testo = readFileSync(join(RADICE, '.github', 'workflows', wf), 'utf8');
    assert.doesNotMatch(testo, /grep[^\n]*not ok\|location/, `${wf}: il filtro teneva solo nome e posizione`);
    assert.match(testo, /node scripts\/rossi-unit\.mjs (esiti-unit\/)?unit\.log/, wf);
  }
  const imp = readFileSync(join(RADICE, '.github', 'workflows', 'importanti.yml'), 'utf8');
  assert.match(imp, /node scripts\/rossi-unit\.mjs unit\.log > unit-rossi\.txt[^\n]*\n[^\n]*annotazioni-github\.mjs unit-rossi\.txt "Unit rossi su Windows"/,
    'l\'annotazione «Unit rossi su Windows» porta le righe dello script');
});
