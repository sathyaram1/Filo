// #1810.1 — il file con cui la cache dei siti ricorda, dopo un riavvio, da quali altri indirizzi ogni sito ha preso copie:
// si rilegge scartando le voci che non sono origini, e uno rovinato riparte vuoto invece di restare sul disco.
// Il percorso intero (visita, riavvio, cancellazione) sta in tests/cronologia-cache-siti-riavvio.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { aspettaChe } from '../helpers/attese.mjs';

const require = createRequire(import.meta.url);
const MODULO = require.resolve('../../src/main/services/cacheSiti.js');

function nuovo(dir) {
  process.env.FILO_USER_DATA = dir;
  delete require.cache[MODULO];
  return require(MODULO);
}

test('le origini ricordate tornano dopo un riavvio, senza le voci che non sono origini', (t) => {
  const dir = cartellaTemporanea('filo-cache-siti-');
  t.after(() => togliCartella(dir));
  writeFileSync(join(dir, 'cache-siti-terzi.json'), JSON.stringify({
    siti: {
      'https://giornale.it': ['https://cdn.giornale.it', 'https://img.esempio.com', 'non un indirizzo', 'https://img.esempio.com/percorso', 42],
      'https://altro.it/pagina': ['https://cdn.altro.it'],
      'file:///c': ['https://x.it'],
    },
  }));
  const C = nuovo(dir);
  assert.deepEqual(C.terziDi('https://giornale.it/articolo?x=1'), ['https://cdn.giornale.it', 'https://img.esempio.com']);
  assert.deepEqual(C.terziDi('https://altro.it/pagina'), []);
  assert.deepEqual(C.terziDi('https://mai-visto.it/'), []);
});

test('un file rovinato riparte vuoto, e sul disco non resta l\'elenco di prima', async (t) => {
  const dir = cartellaTemporanea('filo-cache-siti-');
  t.after(() => togliCartella(dir));
  const f = join(dir, 'cache-siti-terzi.json');
  writeFileSync(f, '{"siti": {"https://giornale.it": ["https://cdn.giornale.it"');
  const C = nuovo(dir);
  assert.deepEqual(C.terziDi('https://giornale.it/'), []);
  const vuoto = () => { try { return JSON.stringify(JSON.parse(readFileSync(f, 'utf8'))) === '{"siti":{}}'; } catch (_) { return false; } };
  await aspettaChe(vuoto, { cosa: 'il file rovinato riscritto vuoto' });
});
