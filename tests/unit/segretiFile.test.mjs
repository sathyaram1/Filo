// #3493 — le password dentro un file: non arrivano a un modello, e una modifica chiesta a Filo non le cancella.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const S = createRequire(import.meta.url)('../../src/shared/segretiFile.js');

const PHP = [
  '<?php',
  "define('DB_NAME', 'ceramiche');",
  "define('DB_PASSWORD', 'vecchiaPass1!');",
  "define('AUTH_KEY', 'k9$Lm!');",
  "$conf['password'] = \"abc\";",
  "$limite = '32M';",
].join('\n');

const valori = (t) => S.trova(t).map((x) => t.slice(x.da, x.a));

test('trova password e chiavi nelle forme dei file di impostazioni, e lascia stare il resto', () => {
  assert.deepEqual(valori(PHP), ['vecchiaPass1!', 'k9$Lm!', 'abc']);
  assert.deepEqual(valori('DB_PASS=hunter2\nPORT=3306\nexport API_KEY="xy-9"'), ['hunter2', 'xy-9']);
  assert.deepEqual(valori('utente: marta\npassword: segreto99\nurl: mysql://root:p4ss@localhost/x'), ['segreto99', 'p4ss']);
  assert.deepEqual(valori('{ "user": "a", "password": "Zeta!44", "n": 1 }'), ['Zeta!44']);
  assert.deepEqual(valori('const token = process.env.TOKEN;\nlet password = null;\npassword = getPassword()'), []);
  const pem = '-----BEGIN PRIVATE KEY-----\nMIIabc\nDEF\n-----END PRIVATE KEY-----';
  assert.deepEqual(valori(pem), ['MIIabc', 'DEF']);
});

test('il testo per il modello non contiene nessun segreto', () => {
  const o = S.oscura(PHP);
  for (const v of ['vecchiaPass1!', 'k9$Lm!', '"abc"']) assert.ok(!o.includes(v), v);
  assert.ok(o.includes("define('DB_NAME', 'ceramiche');"));
});

test('la password nuova detta dall\'utente finisce nel file, quella non detta resta la sua', () => {
  const citato = "define('DB_PASSWORD', '[dato riservato]');";
  const p = S.posto(PHP, citato);
  assert.equal(PHP.slice(p.da, p.a), "define('DB_PASSWORD', 'vecchiaPass1!');");
  assert.equal(S.rimetti(citato, { detti: ['Nuova#7'], cerano: p.segreti }), "define('DB_PASSWORD', 'Nuova#7');");
  const largo = "define('DB_PASSWORD', '[dato riservato]');\ndefine('AUTH_KEY', '[dato riservato]');";
  const q = S.posto(PHP, largo);
  assert.equal(S.rimetti(`// chiavi\n${largo}`, { cerano: q.segreti }), `// chiavi\n${PHP.slice(q.da, q.a)}`);
  assert.equal(S.rimetti(`${citato}\n${citato}`, { cerano: ['una'] }), null, 'senza un valore certo non si scrive');
});

test('un pezzo citato che non c\'è, o c\'è due volte, non dice dove', () => {
  assert.equal(S.posto('a=1\na=1', 'a=1'), null);
  assert.equal(S.posto(PHP, 'niente'), null);
  assert.deepEqual(S.posto(PHP, "'32M'").segreti, []);
});
