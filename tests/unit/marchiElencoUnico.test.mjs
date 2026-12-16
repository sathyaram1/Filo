// #1816 — un solo posto per ogni indirizzo dei marchi e per ogni regola del controllo d'imitazione, e le pagine web non si
// portano dietro il controllo coi suoi elenchi: lo chiede il menu al main.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(import.meta.dirname, '..', '..');
const { BRANDS, LEGIT_DOMAINS } = require(join(ROOT, 'src/main/services/safebrowse/brands.js'));
const { normalize } = require(join(ROOT, 'src/main/services/safebrowse/normalize.js'));
const { matchBrands } = require(join(ROOT, 'src/main/services/safebrowse/signals.js'));
const { EXTRA } = require(join(ROOT, 'src/main/services/safebrowse/whitelist.js'));
const { piuVisitato } = require(join(ROOT, 'src/main/services/safebrowse/piuVisitati.js'));

test('ogni indirizzo di un marchio è scritto una volta sola', () => {
  const doppi = [];
  for (const b of BRANDS) {
    const visti = new Set();
    for (const d of b.domains) { if (visti.has(d)) doppi.push(`${b.token}:${d}`); visti.add(d); }
  }
  assert.deepEqual(doppi, []);
  const marchi = new Set(BRANDS.flatMap((b) => b.domains));
  assert.deepEqual(EXTRA.filter((d) => marchi.has(d)), [], 'già fra i marchi: la lista dei fidati li prende da lì');
});

// La regola di #965.3 (un indirizzo che l'elenco dei più visitati esenta già non si scrive fra i marchi) è caduta col
// classificatore (#1375): gli indirizzi dei marchi sono anche gli esempi di siti veri da cui il modello si rigenera
// (scripts/addestra-imitazioni.mjs), e senza quelli di paese impara che il marchio nel nome è innocuo.
test('gli indirizzi di paese dei marchi restano fra gli esempi veri del classificatore', () => {
  for (const d of ['google.it', 'google.de', 'amazon.co.za', 'santander.co.uk']) {
    assert.ok(LEGIT_DOMAINS.has(d), d);
    assert.ok(piuVisitato(d), `${d} non è più fra i più visitati: scegli un altro esempio`);
    const m = matchBrands(normalize(`https://www.${d}/`));
    assert.ok(!m.strict && !m.weak && !m.broad, d);
  }
});

test('le coppie di lettere finte (rn, vv) stanno in un posto solo', () => {
  const dir = join(ROOT, 'src/main/services/safebrowse');
  const file = [...readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => join(dir, f)), join(ROOT, 'src/shared/linkSospetto.js')];
  const posti = file.filter((f) => /\/rn\/g/.test(readFileSync(f, 'utf8')));
  assert.equal(posti.length, 1, posti.join(', '));
});

test('in una pagina web il modulo dei link non carica il controllo coi marchi e i siti più visitati', () => {
  const codice = `process.type = 'renderer';
    require(${JSON.stringify(join(ROOT, 'src/shared/linkSospetto.js'))});
    const caricati = Object.keys(require.cache).filter((k) => /safebrowse[\\\\/](engine|brands|piuVisitati|signals)\\.js$|siti-piu-visitati/.test(k));
    process.stdout.write(JSON.stringify({ caricati, api: typeof globalThis.SN_LINK_SOSPETTO.esame }));`;
  const r = spawnSync(process.execPath, ['-e', codice], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { caricati: [], api: 'function' });
});
