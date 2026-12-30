// #2651.1 — il contagocce su tutto lo schermo (src/main/contagocce.js): quali foto chiedere al sistema, quale pezzo va a
// ogni schermo, il permesso del Mac e il confine coi siti. Le finestre vere le prova tests/color-picker.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const C = require(join(ROOT, 'src', 'main', 'contagocce.js'));
const W = require(join(ROOT, 'src', 'main', 'services', 'impostazioniPerOrigine.js'));

const schermo = (id, x, y, width, height, scaleFactor = 1) => ({ id, bounds: { x, y, width, height }, scaleFactor });
const foto = (displayId, larghezza, altezza) => ({ displayId, larghezza, altezza });

test('uno schermo solo si chiede una volta, alla sua grandezza vera (anche al 125%)', () => {
  assert.deepEqual(C.grandezzeDaChiedere([schermo('1', 0, 0, 1536, 864, 1.25)]), [{ width: 1920, height: 1080 }]);
});

test('con due schermi si chiede ognuno alla sua grandezza e l\'insieme per la foto unica di X11', () => {
  const g = C.grandezzeDaChiedere([schermo('1', 0, 0, 1920, 1080), schermo('2', 1920, 0, 2560, 1440)]);
  assert.deepEqual(g, [{ width: 1920, height: 1080 }, { width: 2560, height: 1440 }, { width: 4480, height: 1440 }]);
});

test('una foto per schermo (Windows, Mac): ognuno ha la sua, intera', () => {
  const schermi = [schermo('1', 0, 0, 1920, 1080), schermo('2', 1920, 0, 1280, 1024)];
  const p = C.pezziDelloSchermo([[foto('1', 1920, 1080), foto('2', 1280, 1024)]], schermi);
  assert.deepEqual(p.map((x) => [x.schermo, x.foto, x.ritaglio]), [
    ['1', 0, { x: 0, y: 0, width: 1920, height: 1080 }],
    ['2', 1, { x: 0, y: 0, width: 1280, height: 1024 }],
  ]);
  assert.deepEqual(p[1].rect, { x: 1920, y: 0, width: 1280, height: 1024 });
});

test('la foto unica di X11 si ritaglia per schermo, anche con uno schermo sopra l\'altro', () => {
  const schermi = [schermo('1', 0, 0, 1920, 1080), schermo('2', 0, -1024, 1280, 1024)];
  const p = C.pezziDelloSchermo([[foto('', 1920, 2104)]], schermi);
  assert.deepEqual(p.map((x) => [x.schermo, x.ritaglio]), [
    ['1', { x: 0, y: 1024, width: 1920, height: 1080 }],
    ['2', { x: 0, y: 0, width: 1280, height: 1024 }],
  ]);
});

test('fra più richieste vince la foto alla grandezza vera dello schermo, non una ingrandita o rimpicciolita', () => {
  const schermi = [schermo('1', 0, 0, 1920, 1080), schermo('2', 1920, 0, 1280, 720, 2)];
  const richieste = [
    [foto('1', 1920, 1080), foto('2', 1920, 1080)],
    [foto('1', 2560, 1440), foto('2', 2560, 1440)],
  ];
  const p = C.pezziDelloSchermo(richieste, schermi);
  assert.deepEqual(p.map((x) => [x.schermo, x.richiesta]), [['1', 0], ['2', 1]]);
});

test('una foto vuota o nera (larghezza 0) non copre nessuno schermo', () => {
  assert.deepEqual(C.pezziDelloSchermo([[foto('1', 0, 0)]], [schermo('1', 0, 0, 1920, 1080)]), []);
});

test('Wayland: lo schermo scelto nel selettore non porta il nome, lo trovano le proporzioni e poi il puntatore', () => {
  const schermi = [schermo('1', 0, 0, 1920, 1080), schermo('2', 1920, 0, 1280, 1024)];
  const solo2 = C.pezziDelloSchermo([[foto('', 1280, 1024)]], schermi);
  assert.deepEqual(solo2.map((x) => x.schermo), ['2']);
  const gemelli = [schermo('1', 0, 0, 1920, 1080), schermo('2', 1920, 0, 1920, 1080)];
  assert.deepEqual(C.pezziDelloSchermo([[foto('', 1920, 1080)]], gemelli, '2').map((x) => x.schermo), ['2']);
  assert.deepEqual(C.pezziDelloSchermo([[foto('', 1920, 1080)]], gemelli, '1').map((x) => x.schermo), ['1']);
});

test('il puntatore nelle coordinate del pezzo, o null fuori', () => {
  const r = { x: 1920, y: 0, width: 1280, height: 1024 };
  assert.deepEqual(C.dentro(r, { x: 2000, y: 10 }), { x: 80, y: 10 });
  assert.equal(C.dentro(r, { x: 100, y: 10 }), null);
  assert.equal(C.dentro(r, null), null);
});

test('solo un colore #RRGGBB torna dalla finestra della lente', () => {
  for (const ok of ['#12AB34', '#000000']) assert.ok(C.COLORE.test(ok));
  for (const no of ['#12ab3', '12AB34', '#12AB34;', '<b>', '']) assert.equal(C.COLORE.test(no), false, no);
});

test('Mac senza ancora la risposta: chiede il permesso e non copre niente', async () => {
  let chiesto = 0;
  const { scegli } = C.crea({
    sistema: {
      piattaforma: () => 'darwin', permessoMac: () => 'not-determined', chiediPermessoMac: async () => { chiesto++; },
      fotoPagina: async () => { throw new Error('non doveva fotografare'); },
    },
  });
  assert.deepEqual(await scegli({}), { ok: false, code: 'permesso' });
  assert.equal(chiesto, 1);
});

test('Mac col permesso negato: il pannello si apre una volta, poi solo la pagina', async () => {
  let pannelli = 0;
  const { scegli } = C.crea({
    sistema: {
      piattaforma: () => 'darwin', permessoMac: () => 'denied', apriPannello: async () => { pannelli++; },
      finestraDi: () => null, fotoPagina: async () => null,
    },
  });
  assert.deepEqual(await scegli({}), { ok: false, code: 'fuori_vista' });
  assert.deepEqual(await scegli({}), { ok: false, code: 'fuori_vista' });
  assert.equal(pannelli, 1);
});

test('da un sito il contagocce passa solo dalla scheda in uso e col clic dell\'utente, uno per clic', () => {
  assert.equal(W.domandaAmmessaDaUnSito('contagocce', { schedaInVista: true }), true);
  assert.equal(W.domandaAmmessaDaUnSito('contagocce', { schedaInVista: false }), false);
  assert.equal(W.vuoleUnGesto('contagocce'), true);
  assert.ok(W.DOMANDE_WEB_UNA_PER_GESTO.has('contagocce'));
});
