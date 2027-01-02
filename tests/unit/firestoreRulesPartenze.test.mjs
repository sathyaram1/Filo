// Sentinella sulle regole del registro delle partenze (#3072): lo legge e lo allunga solo l'owner, nessuno lo riscrive.
// La collezione è quella che scrive src/main/services/partenze.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { ROOT } from '../helpers/condivisi.mjs';

const require = createRequire(import.meta.url);
const RULES = readFileSync(join(ROOT, 'firestore.rules'), 'utf8');
const { REGISTRO } = require(join(ROOT, 'src', 'main', 'services', 'partenze.js'));

function regole(match) {
  const righe = RULES.split('\n');
  const i = righe.findIndex((r) => r.startsWith(`    match /${match}`));
  assert.ok(i >= 0, `manca il blocco match /${match}`);
  const j = righe.findIndex((r, k) => k > i && /^ {4}\}\s*$/.test(r));
  return [...righe.slice(i, j + 1).join('\n').replace(/\/\/[^\n]*/g, ' ').matchAll(/allow\s+([a-z,\s]+?)\s*:\s*if\s+([\s\S]*?);/g)]
    .map((m) => ({ verbi: m[1].split(',').map((v) => v.trim()), cond: m[2].replace(/\s+/g, ' ').trim() }));
}

test('il registro delle partenze: solo l\'owner lo legge e aggiunge, con l\'ora del server; nessuno riscrive o toglie', () => {
  const r = regole(`${REGISTRO}/{`);
  assert.deepEqual(r.map((x) => x.verbi), [['read'], ['create'], ['update', 'delete']]);
  assert.equal(r[0].cond, 'isAdmin()');
  assert.match(r[1].cond, /^isAdmin\(\) &&/);
  assert.doesNotMatch(r[1].cond, /\|\|/);
  assert.match(r[1].cond, /quando == request\.time/);
  assert.equal(r[2].cond, 'false');
  const ammessi = r[1].cond.match(/hasOnly\(\[([^\]]+)\]/)[1].split(',').map((x) => x.trim().replace(/'/g, '')).sort();
  assert.deepEqual(ammessi, ['a', 'annulla', 'da', 'quando', 'voce'], 'i campi che scrive il canale');
});

test('il documento con le partenze lo scrive solo l\'owner', () => {
  assert.deepEqual(regole('config/models').find((x) => x.verbi.includes('write')).cond, 'isAdmin() && aperto()');
});
