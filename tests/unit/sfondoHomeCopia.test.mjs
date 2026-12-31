// #2649 — l'immagine della home è una copia nella cartella dati: la mettono solo le pagine di Filo, la pulizia delle
// copie orfane all'avvio la lascia finché il token la nomina, un file che non è una foto lo dice, e nel backup viaggia
// intera e torna copia all'importazione. Electron e le impostazioni sono finti, il disco è vero.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { existsSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const userData = cartellaTemporanea('filo-sfondo-');
process.env.FILO_USER_DATA = userData;
after(() => togliCartella(userData));

let settings = { themeTokens: {} };
const caricaOriginale = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return { app: { getPath: () => userData, isPackaged: false } };
  if (/impostazioniEffettive$/.test(request)) {
    return { applySettingsUpdate: async (p) => { settings = { ...settings, ...p }; return settings; } };
  }
  if (/registroCambi$/.test(request)) return { lista: async () => cambi };
  return caricaOriginale.call(this, request, parent, isMain);
};
let cambi = [];

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'constants.js'));
require(join(ROOT, 'src', 'shared', 'messages.js'));
require(join(ROOT, 'src', 'shared', 'themeTokens.js'));
require(join(ROOT, 'src', 'shared', 'sfondoHome.js'));
globalThis.SN_STORAGE = { getSettings: async () => settings };
const Copie = require(join(ROOT, 'src', 'main', 'services', 'copieIcone.js'));
const { MSG } = globalThis.SN_MSG;

// Il dominio dei messaggi, registrato come all'avvio: è lui che carica il modulo dello sfondo.
const registro = new Map();
require(join(ROOT, 'src', 'main', 'services', 'handlers', 'sfondoHome.js'))((t, fn) => registro.set(t, fn), { MSG });
const Sfondo = require(join(ROOT, 'src', 'main', 'services', 'sfondoHome.js'));
const chiedi = (dataUrl, origine) => registro.get(MSG.SFONDO_HOME_IMPOSTA)({ dataUrl }, {}, origine);

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const fileDi = (rif) => join(userData, 'icone', Copie.nomeDa(rif));

test('dalle Preferenze l\'immagine diventa una copia e il token la nomina; da un sito no', async () => {
  const dalSito = await chiedi(PNG, 'https://esempio.it');
  assert.equal(dalSito.ok, false);
  assert.equal(settings.themeTokens['home.sfondo'], undefined);

  const r = await chiedi(PNG, 'filo://preferences');
  assert.equal(r.ok, true);
  assert.match(r.rif, /^filo:\/\/icone\/[0-9a-f]{40}\.png$/);
  assert.equal(settings.themeTokens['home.sfondo'], r.rif);
  assert.ok(existsSync(fileDi(r.rif)));
});

test('la pulizia all\'avvio lascia l\'immagine finché la nominano il token, il carosello o un cambio da annullare', async () => {
  const rif = settings.themeTokens['home.sfondo'];
  await new Promise((ok) => setTimeout(ok, Copie.GRAZIA_MS + 50));
  await Copie.pulisci();
  assert.ok(existsSync(fileDi(rif)), 'l\'immagine in uso resta');
  settings = { ...settings, themeTokens: {}, caroselloSfondo: { immagini: [{ src: rif }] } };
  await Copie.pulisci();
  assert.ok(existsSync(fileDi(rif)), 'un\'immagine del carosello resta');
  settings = { ...settings, caroselloSfondo: { immagini: [] } };
  cambi = [{ cambi: [{ chiave: 'themeTokens.home.sfondo', prima: rif, dopo: '' }] }];
  await Copie.pulisci();
  assert.ok(existsSync(fileDi(rif)), 'Annulla deve poterla rimettere');
  cambi = [];
  await Copie.pulisci();
  assert.ok(!existsSync(fileDi(rif)), 'tolta dalla home, la copia se ne va');
});

test('un file che non è una foto, un disegno svg o un\'immagine enorme lo dicono, e lo sfondo resta com\'era', async () => {
  const prima = { ...settings.themeTokens };
  const rotta = await Sfondo.imposta('data:image/jpeg;base64,bm9uIHNvbm8gdW5hIGZvdG8=');
  assert.equal(rotta.ok, false);
  assert.match(rotta.frase, /JPEG, PNG o WebP/);
  const svg = await Sfondo.imposta(`data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64')}`);
  assert.equal(svg.ok, false);
  const enorme = await Sfondo.imposta(`data:image/png;base64,${'A'.repeat(Math.ceil((Sfondo.TETTO_BYTE + 1024) / 3) * 4)}`);
  assert.equal(enorme.ok, false);
  assert.match(enorme.frase, /troppo grande.*12 MB/);
  assert.equal((await Sfondo.imposta('https://esempio.it/foto.jpg')).ok, false);
  assert.deepEqual(settings.themeTokens, prima);
});

test('nel backup l\'immagine viaggia intera e all\'importazione torna una copia', async () => {
  const r = await Sfondo.imposta(PNG);
  const esportate = await Sfondo.perEsportare(settings);
  assert.equal(esportate.themeTokens['home.sfondo'], PNG);
  assert.equal(settings.themeTokens['home.sfondo'], r.rif, 'l\'esportazione non tocca le impostazioni vere');
  const importate = await Sfondo.daImportare({ ...esportate, themeTokens: { ...esportate.themeTokens } });
  assert.equal(importate.themeTokens['home.sfondo'], r.rif);
  const rotte = await Sfondo.daImportare({ themeTokens: { 'home.sfondo': 'data:image/png;base64,AAAA', accent: '#123456' } });
  assert.deepEqual(rotte.themeTokens, { accent: '#123456' });
});

test('nel backup il carosello viaggia con le immagini intere, e su un altro computer tornano copie', async () => {
  const rif = await Sfondo.aCopia(PNG);
  const giro = { immagini: [{ src: rif, autore: 'Anna', licenza: 'CC BY 4.0' }], ogni: '1h' };
  const esportate = await Sfondo.perEsportare({ themeTokens: {}, caroselloSfondo: giro });
  assert.equal(esportate.caroselloSfondo.immagini[0].src, PNG);
  const viaggiate = JSON.parse(JSON.stringify(esportate));
  rmSync(fileDi(rif));
  const importate = (await Sfondo.daImportare(viaggiate)).caroselloSfondo;
  assert.ok(existsSync(fileDi(importate.immagini[0].src)), 'la copia è sul disco del computer nuovo');
  assert.deepEqual([importate.immagini[0].src, importate.immagini[0].autore, importate.ogni], [rif, 'Anna', '1h']);
});
