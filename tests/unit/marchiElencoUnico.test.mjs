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

// Restano a mano, anche se l'elenco li pulisce già: i siti dove si accede o si paga, perché fra i marchi l'identità è certa
// e la pagina dove scrivi la password non passa dal giudizio del modello; x.com, t.me e live.com anche perché solo
// l'indirizzo intero riconosce x.com.accesso-sicuro.net, che non porta il nome del marchio.
const ECCEZIONI = new Set([
  'amazon.it', 'amazon.co.uk', 'amazon.de', 'amazon.fr', 'amazon.es', 'amazon.nl', 'amazon.ca', 'amazon.se', 'amazon.pl',
  'amazon.ae', 'amazon.sg', 'amazon.in', 'amazon.co.jp', 'amazon.com.au', 'amazon.com.br',
  'ebay.it', 'ebay.de', 'ebay.co.uk', 'ebay.fr', 'ebay.es', 'ebay.ca', 'ebay.com.au', 'ebay.at', 'ebay.ch', 'ebay.nl',
  'ebay.be', 'ebay.ie', 'ebay.pl',
  'posteitaliane.it', 'live.com', 'office365.com', 'x.com', 't.me', 'steamcommunity.com', 'yahoo.co.jp',
]);

test('un indirizzo di un marchio che l’elenco dei più visitati pulisce già non è scritto a mano (#965.3)', () => {
  const principali = new Set(BRANDS.map((b) => b.domains[0]));
  const aMano = [];
  for (const d of new Set(BRANDS.flatMap((b) => b.domains))) {
    if (principali.has(d) || ECCEZIONI.has(d) || !piuVisitato(d)) continue;
    // Senza la voce fra i marchi: se l'elenco basta a non dare l'avviso, la voce è un doppione. Resta chi l'elenco non
    // esenta, come un nome da truffa (mybrt.it, tiktokshop.com).
    const marchio = LEGIT_DOMAINS.get(d);
    LEGIT_DOMAINS.delete(d);
    try {
      const m = matchBrands(normalize(`https://www.${d}/`));
      if (!m.strict && !m.weak && !m.broad) aMano.push(d);
    } finally { LEGIT_DOMAINS.set(d, marchio); }
  }
  assert.deepEqual(aMano, [], 'l’elenco dei più visitati li copre: si tolgono dai marchi, o vanno fra le eccezioni col motivo');
  assert.deepEqual([...ECCEZIONI].filter((d) => !LEGIT_DOMAINS.has(d) || !piuVisitato(d)), [], 'eccezione che non serve più');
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
