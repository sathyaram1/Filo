// Una foto della chat trascinata nel campo (#2272.1) porta l'indirizzo della sua copia: i byte li dà il main a una
// pagina di Filo, mai a un sito. La strada nella pagina: tests/chat-immagini.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const userData = cartellaTemporanea('filo-trascinata-copie-');
process.env.FILO_USER_DATA = userData;
const caricaOriginale = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return { app: { getPath: () => userData }, nativeImage: null };
  return caricaOriginale.call(this, request, parent, isMain);
};
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
globalThis.self = globalThis;
require(join(ROOT, 'src', 'shared', 'tipiImmagine.js'));
require(join(ROOT, 'src', 'shared', 'indirizziTrascinati.js'));
const Copie = require(join(ROOT, 'src', 'main', 'services', 'copieIcone.js'));
const T = require(join(ROOT, 'src', 'main', 'immagineTrascinata.js'));

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const trascinamento = (dati) => ({ types: Object.keys(dati), getData: (t) => dati[t] || '' });

test('la copia di una foto di Filo trascinata è un\'immagine, e una pagina di Filo ne riceve i byte', async () => {
  const rif = await Copie.conserva(PNG);
  assert.match(rif, /^filo:\/\/icone\/[0-9a-f]{40}\.png$/);
  // Senza DOMParser (qui) l'HTML non si legge: vale l'indirizzo, che col nome di un'immagine basta.
  const dt = trascinamento({ 'text/uri-list': rif });
  assert.equal(globalThis.SN_INDIRIZZI_TRASCINATI.forseImmagine(dt), true);
  assert.equal(globalThis.SN_INDIRIZZI_TRASCINATI.immagine(dt).url, rif);
  const r = await T.scarica(rif, null, {});
  assert.equal(r.ok, true);
  assert.equal(r.dataUrl, `data:image/png;base64,${PNG.toString('base64')}`);
});

test('a un sito la copia non si dà, e una copia che non c\'è più lo dice', async () => {
  const rif = await Copie.conserva(PNG);
  const sito = await T.scarica(rif, null, { perUnSito: { credenziali: 'omit' } });
  assert.equal(sito.ok, false);
  assert.equal(sito.dataUrl, undefined);
  assert.ok(sito.motivo);
  const sparita = await T.scarica(`filo://icone/${'b'.repeat(40)}.png`, null, {});
  assert.equal(sparita.ok, false);
  assert.match(sparita.motivo, /non c’è più/);
});
