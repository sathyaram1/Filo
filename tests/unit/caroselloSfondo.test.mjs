// #3498 — il carosello dello sfondo: quando tocca alla prossima, e che non copra mai uno sfondo scelto a mano.
// Impostazioni e copie sono finte; le regole e l'orologio sono quelli dell'app.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
let settings;
let disco;
let mancanti;
const caricaOriginale = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return { app: { isPackaged: false } };
  if (/\/sfondoHome$/.test(request) && !/shared/.test(request)) return { ...caricaOriginale.call(this, request, parent, isMain), aCopia: async (src) => (mancanti.has(src) ? '' : src) };
  if (/copieIcone$/.test(request)) return { ...caricaOriginale.call(this, request, parent, isMain), comeDato: async () => 'x' };
  if (/impostazioniEffettive$/.test(request)) return { applySettingsUpdate: async (p) => { settings = { ...settings, ...p }; } };
  if (/registroCambi$/.test(request)) return { con: (_p, fn) => fn() };
  return caricaOriginale.call(this, request, parent, isMain);
};
for (const m of ['constants', 'themeTokens', 'sfondoHome']) require(join(ROOT, 'src', 'shared', `${m}.js`));
globalThis.SN_STORAGE = { getSettings: async () => settings };
globalThis.chrome = { storage: { local: { get: async (k) => ({ [k]: disco[k] }), set: async (p) => { Object.assign(disco, p); } } } };
const Carosello = require(join(ROOT, 'src', 'main', 'services', 'caroselloSfondo.js'));
const Sfondo = require(join(ROOT, 'src', 'main', 'services', 'sfondoHome.js'));
const S = globalThis.SN_SFONDO_HOME;

const RIF = [1, 2, 3, 4].map((k) => `filo://icone/${String(k).repeat(40)}.jpg`);
const adesso = () => S.sfondoDi(settings);
const alle = (g, h = 12) => new Date(2026, 11, g, h).getTime();
beforeEach(() => { settings = { themeTokens: {} }; disco = {}; mancanti = new Set(); });

test('ogni giorno cambia al cambio di data, in ordine e in tondo, e un\'immagine sparita dal disco si salta', async () => {
  assert.equal((await Carosello.metti(RIF.slice(0, 3).map((src) => ({ src })))).inMoto, true);
  assert.equal(adesso(), RIF[0]);
  assert.equal(await Carosello.guarda(alle(20, 23)), false);
  assert.equal(await Carosello.guarda(alle(20, 23) + 1000), false);
  assert.equal(await Carosello.guarda(alle(21, 0)), true);
  assert.equal(adesso(), RIF[1]);
  assert.equal(await Carosello.guarda(alle(21, 22)), false);
  await Carosello.guarda(alle(22));
  await Carosello.guarda(alle(23));
  assert.equal(adesso(), RIF[0]);
  mancanti.add(RIF[1]);
  await Carosello.guarda(alle(24));
  await Carosello.guarda(alle(25));
  assert.equal(adesso(), RIF[2]);
  assert.deepEqual(settings.caroselloSfondo.immagini.map((i) => i.src), [RIF[0], RIF[2]]);
});

test('uno sfondo messo a mano ferma il giro, e rimettendone uno del giro riparte; tolta quella che si vede passa la prossima', async () => {
  await Carosello.metti(RIF.slice(0, 3).map((src) => ({ src })), { ogni: '1h' });
  settings.themeTokens = { [S.TOKEN]: RIF[3] };
  await Carosello.guarda(alle(20));
  await Carosello.guarda(alle(25));
  assert.equal(adesso(), RIF[3]);
  settings.themeTokens = { [S.TOKEN]: RIF[1] };
  await Carosello.guarda(alle(25));
  assert.equal(await Carosello.guarda(alle(25, 13)), true);
  assert.equal(adesso(), RIF[2]);
  const r = await Carosello.togli(RIF[2]);
  assert.equal(adesso(), RIF[0]);
  assert.deepEqual([r.inMoto, r.immagini.length], [true, 2]);
  for (const una of [[RIF[0]], [RIF[0], RIF[0]]]) assert.equal((await Carosello.metti(una.map((src) => ({ src })))).ok, false, 'una sola immagine, o due copie della stessa, non è un carosello');
});

test('lo sfondo di adesso entra nel giro con autore e licenza, come l\'immagine aggiunta', async () => {
  const chi = (k) => ({ autore: `Autrice ${k}`, licenza: 'CC BY-SA 4.0' });
  await Sfondo.metti(RIF[0], { src: RIF[0], ...chi(1) });
  await Carosello.aggiungi([{ src: RIF[1], sfondo: true, ...chi(2) }]);
  assert.deepEqual(settings.caroselloSfondo.immagini.map(({ src, autore, licenza }) => ({ src, autore, licenza })), [{ src: RIF[0], ...chi(1) }, { src: RIF[1], ...chi(2) }]);
});
