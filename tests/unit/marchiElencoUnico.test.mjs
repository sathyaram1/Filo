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
const { BRANDS } = require(join(ROOT, 'src/main/services/safebrowse/brands.js'));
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

test('i siti nazionali che l’elenco dei più visitati copre non sono aggiunti a mano ai marchi', () => {
  const marchi = new Set(BRANDS.flatMap((b) => b.domains));
  const esempi = ['amazon.com.mx', 'amazon.com.tr', 'amazon.sa', 'amazon.eg', 'google.com.mx', 'google.com.tr', 'google.co.za',
    'apple.news', 'revolut.me', 'aboutamazon.com', 'protonvpn.com'];
  assert.deepEqual(esempi.filter((d) => piuVisitato(d) && marchi.has(d)), []);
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
