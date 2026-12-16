// #810.14, #1843 giro 1 — un indice dei documenti scritto da una versione di prima può avere già dentro i file della
// cartella dati di Filo (una ricerca fatta per l'occasione in una cartella che la contiene): la ricerca non li propone.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'urlNav.js'));
require(join(ROOT, 'src', 'shared', 'cmdClassify.js'));
const DatiFilo = require(join(ROOT, 'src', 'main', 'services', 'datiFilo.js'));
const Indice = require(join(ROOT, 'src', 'main', 'services', 'documentiIndice.js'));
const Testo = require(join(ROOT, 'src', 'main', 'services', 'documentiTesto.js'));

const CHIAVE = 'FINTA-chiave-indice-vecchio-3c9e1a7b';
let CASA;
let DATI;

before(() => {
  CASA = cartellaTemporanea('filo-indice-vecchio-');
  const CONFIG = join(CASA, '.config');
  DATI = join(CONFIG, 'Filo');
  const DOC = join(CASA, 'Documenti');
  const INDICE = join(CASA, 'indice');
  for (const d of [DATI, DOC, join(INDICE, 'documenti')]) mkdirSync(d, { recursive: true });
  const segreto = join(DATI, 'note.txt');
  writeFileSync(segreto, `bolletta energia ${CHIAVE}`);
  writeFileSync(join(DOC, 'bolletta.txt'), 'bolletta energia di marzo');
  // L'indice di una versione di prima: `.config` cercata per l'occasione, e dentro il file della cartella dati già letto.
  const m = statSync(segreto).mtimeMs;
  const righe = [
    { o: CONFIG, q: 1 },
    { p: segreto, n: 'note.txt', t: `bolletta energia ${CHIAVE}`, m, s: statSync(segreto).size, k: 'txt' },
  ];
  writeFileSync(join(INDICE, 'documenti', 'indice.jsonl'), `${righe.map((r) => JSON.stringify(r)).join('\n')}\n`);
  DatiFilo._perLeProve.cartella(DATI);
  Indice._azzera();
  Indice.configura({ impostazioni: async () => ({ documenti: { cartelle: [DOC] } }), cartellaDati: () => INDICE, estrai: (p) => Testo.estrai(p), casa: () => CASA });
});
after(() => { DatiFilo._perLeProve.cartella(null); Indice._azzera(); if (CASA) togliCartella(CASA); });

test('un file della cartella dati già nell\'indice di una versione di prima non torna fra i risultati', async () => {
  // Fermata dall'utente prima che il giro rilegga le cartelle: i risultati vengono dall'indice com'era sul disco.
  const fermata = await Indice.cerca('bolletta energia', { cartella: join(CASA, '.config'), segnale: AbortSignal.abort() });
  assert.equal(fermata.fermata, true);
  const tutto = await Indice.cerca('bolletta energia');
  assert.ok(tutto.risultati.some((x) => x.nome === 'bolletta.txt'), JSON.stringify(tutto.risultati));
  const sopra = await Indice.cerca('bolletta energia', { cartella: join(CASA, '.config') });
  for (const r of [fermata, tutto, sopra]) {
    assert.ok(!r.risultati.some((x) => x.percorso.startsWith(DATI)), JSON.stringify(r.risultati));
    assert.ok(!JSON.stringify(r).includes(CHIAVE));
  }
});
