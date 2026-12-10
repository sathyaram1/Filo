// Il lanciatore degli unit davanti a un node --test appeso lui, col ciclo fermo (#3075): si chiude da solo, albero
// compreso, senza aspettare il tetto sull'avanzamento. Le regole stanno in scripts/run-unit-tests.mjs.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

import {
  zombiDi, guardiaRaccolta, discendenti, guardiaPerFile, testoRunnerAppeso, testoDelFermo, lanciaSorvegliato, leggiProcessi,
} from '../../scripts/run-unit-tests.mjs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { aspettaChe } from '../helpers/attese.mjs';

test('i figli usciti e non raccolti si leggono da ps, solo quelli del padre dato', () => {
  const ps = ['  10     1 Ss', '  20    10 Z', '  21    10 Z+', '  22    10 S', '  30    20 Z', 'riga storta', ''].join('\n');
  assert.deepEqual(zombiDi(ps, 10), [20, 21]);
  assert.deepEqual(zombiDi(ps, 20), [30]);
  assert.deepEqual(zombiDi('', 10), []);
});

test('un figlio non raccolto per il margine dice che node --test è fermo; uno raccolto in tempo no', () => {
  const g = guardiaRaccolta(1000);
  assert.equal(g([], 0), false);
  assert.equal(g([5], 100), false);
  assert.equal(g([5], 1099), false);
  assert.equal(g([5], 1100), true);

  const sano = guardiaRaccolta(1000);
  assert.equal(sano([5], 0), false);
  assert.equal(sano([], 500), false, 'raccolto: si dimentica');
  assert.equal(sano([6], 600), false);
  assert.equal(sano([6], 1599), false, 'un altro figlio uscito dopo conta dal suo momento');
  assert.equal(sano([6], 1600), true);
});

test('l\'albero da chiudere comprende la radice e tutti i discendenti, una volta sola', () => {
  const lista = leggiProcessi(['100 1', '200 100', '201 100', '300 200', '301 300', '400 1'].join('\n'));
  assert.deepEqual(discendenti(lista, [100]), [100, 200, 201, 300, 301]);
  assert.deepEqual(discendenti(lista, [200, 300]), [200, 300, 301]);
  assert.deepEqual(discendenti(lista, [999]), [999]);
});

test('chiuso il primo file, se node non ne scrive l\'esito entro il margine la corsa si chiude: non aspetta un altro tetto', () => {
  const g = guardiaPerFile(10_000, 1000);
  assert.equal(g([{ via: 'a' }, {}], 0), null);
  assert.deepEqual(g([], 10_000), { file: ['a'] });
  assert.equal(g([], 10_500), null, 'node scrive l\'esito del chiuso fra un attimo');
  assert.deepEqual(g([], 11_000), { tutto: true }, 'oltre il margine è node --test che non risponde');

  const h = guardiaPerFile(10_000, 1000);
  h([{ via: 'a' }, { via: 'b' }, {}], 0);
  assert.deepEqual(h([], 10_000), { file: ['a', 'b'] });
  assert.equal(h([{ fine: 'a' }], 10_200), null);
  assert.equal(h([], 11_000), null, 'l\'esito di a è arrivato: b è il nuovo primo e ha il suo tempo');
});

test('l\'avviso dice che era appeso node --test, e quali file restavano senza esito', () => {
  const t = testoRunnerAppeso(['/r/tests/unit/a.test.mjs'], 60_000, '/r');
  assert.match(t, /^\[test:unit\] ROSSO: node --test non raccoglieva da 1 minuto un suo processo già uscito: era appeso lui/);
  assert.match(t, /tests\/unit\/a\.test\.mjs/);
  assert.doesNotMatch(testoRunnerAppeso([], 60_000, '/r'), /In corso/);
  assert.match(testoDelFermo({ fermo: ['/x/a.test.mjs'], appeso: 2000 }), /era appeso lui/);
  assert.match(testoDelFermo({ fermo: ['/x/a.test.mjs'], appeso: null }), /non è andato avanti per/);
});

const vivo = (pid) => {
  const r = spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' });
  return r.status === 0 && !!r.stdout.trim() && !r.stdout.trim().startsWith('Z');
};

test('node --test col ciclo fermo e un figlio uscito non raccolto: la corsa si chiude da sola in fretta, coi figli ancora vivi', {
  skip: process.platform === 'win32' && 'su Windows un processo uscito non aspetta il padre: lì vale il margine dopo la chiusura del file',
}, async () => {
  const dir = cartellaTemporanea('filo-runner-appeso-');
  try {
    const avanzamento = join(dir, 'avanzamento.jsonl');
    const file = join(dir, 'fermo.test.mjs');
    const pidVivo = join(dir, 'vivo.pid');
    // Fa le veci di node --test appeso: ignora il SIGTERM, ha un figlio vivo e uno uscito, e gira a vuoto.
    const finto = join(dir, 'runner-appeso.mjs');
    writeFileSync(finto, [
      "import { spawn } from 'node:child_process';",
      "import { writeFileSync } from 'node:fs';",
      'const [avanzamento, file, pidVivo] = process.argv.slice(2);',
      "process.on('SIGTERM', () => {});",
      "writeFileSync(avanzamento, JSON.stringify({ via: file }) + '\\n');",
      // Vive finché c'è la cartella della prova: se l'albero non lo chiude, non resta in giro dopo.
      `const vivo = spawn(process.execPath, ['-e', ${JSON.stringify(`setInterval(() => { if (!require('fs').existsSync(${JSON.stringify(dir)})) process.exit(); }, 200)`)}], { stdio: 'ignore' });`,
      'vivo.unref();',
      'writeFileSync(pidVivo, String(vivo.pid));',
      "const uscito = spawn(process.execPath, ['-e', ''], { stdio: 'ignore' });",
      "uscito.on('spawn', () => { for (const fine = Date.now() + 120000; Date.now() < fine;); });",
    ].join('\n'));
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const t0 = Date.now();
    const r = await lanciaSorvegliato([finto, avanzamento, file, pidVivo], { env, avanzamento, tetto: 10 * 60 * 1000, margine: 1500, raccogli: true });
    const durata = Date.now() - t0;
    assert.deepEqual(r.fermo, [file], JSON.stringify(r));
    assert.equal(r.appeso, 1500);
    assert.equal(r.signal, 'SIGKILL', 'il SIGTERM lo gestirebbe il ciclo fermo');
    assert.ok(durata < 60_000, `chiusa dopo ${durata} ms: il giro a vuoto ne durava 120.000`);
    assert.match(testoDelFermo(r), /era appeso lui.*fermo\.test\.mjs/);
    const pid = Number(readFileSync(pidVivo, 'utf8'));
    await aspettaChe(() => !vivo(pid), { cosa: `il figlio vivo ${pid} chiuso con l'albero` });
  } finally {
    togliCartella(dir);
  }
});
