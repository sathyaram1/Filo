// La copia unica (#2557): cosa finisce negli appunti copiando un collegamento, un'immagine o la parola dell'owner, e cosa
// ne riceve chi incolla. Electron è finto; con quello vero: tests/incolla-per-campo.spec.mjs.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
process.env.FILO_USER_DATA = cartellaTemporanea('filo-copia-');

let dentro = {};
class ClipboardItem { constructor(parti) { this.parti = parti; } }
const clipboard = {
  async write([v]) { dentro = v.parti; },
  async writeText(t) { dentro = { 'text/plain': new Blob([t]) }; },
  async readText() { return dentro['text/plain'] ? dentro['text/plain'].text() : ''; },
  async read() { return [{ types: Object.keys(dentro), getType: async (t) => dentro[t] }]; },
  async has(t) { return t in dentro; },
};
const electronFinto = {
  app: { getPath: () => process.env.FILO_USER_DATA, on() {} }, safeStorage: { isEncryptionAvailable: () => false },
  BrowserWindow: { getFocusedWindow: () => null, getAllWindows: () => [] }, clipboard, ClipboardItem,
};
const caricaOriginale = Module._load;
Module._load = function (request, parent, isMain) {
  return request === 'electron' ? electronFinto : caricaOriginale.call(this, request, parent, isMain);
};
for (const m of ['shared/constants.js', 'shared/clipboardHistory.js', 'main/shim/storage.js', 'main/shim/chrome-api.js']) require(`../../src/${m}`);
const U = require('../../src/main/services/copiaUnica.js');
const A = require('../../src/main/services/cronologiaAppunti.js');
const { CAMPO, FORMA } = globalThis.SN_FORME;

const LINK = 'https://esempio.test/a?x=1&y=2';
const FOTO = 'https://esempio.test/foto.png';
const PNG = Buffer.from('pixel');
const scritto = async (t) => (dentro[t] ? dentro[t].text() : null);

beforeEach(async () => { dentro = {}; await A.svuota(); });

test('un collegamento: l\'indirizzo per chi capisce solo testo, le sue parole col collegamento per gli altri', async () => {
  assert.equal(await U.copia(U.link(LINK, 'leggi di più')), true);
  assert.equal(await scritto('text/plain'), LINK);
  assert.equal(await scritto('text/html'), '<a href="https://esempio.test/a?x=1&amp;y=2">leggi di più</a>');
  const [v] = await A.leggi();
  assert.deepEqual([v.text, /leggi di più/.test(v.html)], [LINK, true]);
});

test('un\'immagine: i pixel, il suo indirizzo e il collegamento che la circonda', async () => {
  await U.copia(U.immagine(PNG, { src: FOTO, alt: 'Un "quadro"', dentro: LINK }));
  assert.equal(await scritto('text/plain'), FOTO);
  assert.equal(await scritto('image/png'), 'pixel');
  assert.match(await scritto('text/html'), /^<a href="https:\/\/esempio\.test\/a\?x=1&amp;y=2"><img src="https:\/\/esempio\.test\/foto\.png" alt="Un &quot;quadro&quot;"><\/a>$/);
});

test('un\'immagine senza un indirizzo da dare non ne inventa uno', async () => {
  for (const src of ['', 'data:image/png;base64,AAAA', 'blob:https://a.it/1', 'javascript:alert(1)']) {
    await U.scrivi(U.immagine(PNG, { src }));
    assert.equal(await scritto('text/plain'), null, src);
    assert.equal(await scritto('image/png'), 'pixel');
  }
});

test('ogni campo riceve la sua forma, e le altre alla pagina non arrivano', async () => {
  await U.scrivi(U.link(LINK, 'leggi di più'));
  const ricco = await U.perIncollare({ campo: CAMPO.RICCO });
  assert.match(ricco.html, />leggi di più<\/a>$/);
  for (const campo of [CAMPO.INDIRIZZO, CAMPO.SEMPLICE, 'inventato']) {
    assert.deepEqual(await U.perIncollare({ campo }), { testo: LINK, html: '', immagine: '', descrivi: false });
  }
  const forzata = await U.perIncollare({ campo: CAMPO.RICCO, forma: FORMA.TESTO });
  assert.equal(forzata.html, '');
});

test('la parola dell\'owner porta il segno riservato: né la guardia né un incolla la mettono in cronologia', async () => {
  await U.scrivi({ testo: 'parola segreta', riservata: true });
  assert.equal(await scritto('text/plain'), 'parola segreta');
  const { riservati, fotoDiSistema, segnoRiservato } = require('../../src/main/services/guardiaAppunti.js');
  assert.ok(segnoRiservato() in dentro);
  assert.equal(await riservati(await fotoDiSistema()), true);
  assert.equal((await U.perIncollare({ campo: CAMPO.SEMPLICE })).testo, 'parola segreta');
  // Un incolla dopo, che in cronologia ci entra, dice che quello di prima ha finito: niente attese a tempo.
  await U.scrivi({ testo: 'testo comune' });
  await U.perIncollare({ campo: CAMPO.SEMPLICE });
  const testi = async () => (await A.leggi()).map((v) => v.text);
  for (let i = 0; i < 500 && !(await testi()).includes('testo comune'); i++) await new Promise((ok) => setTimeout(ok, 10));
  assert.ok((await testi()).includes('testo comune'));
  assert.ok(!(await testi()).includes('parola segreta'));
});

test('niente da copiare: gli appunti di prima restano', async () => {
  await U.scrivi({ testo: 'prima' });
  assert.equal(await U.scrivi({}), false);
  assert.equal(await scritto('text/plain'), 'prima');
});
