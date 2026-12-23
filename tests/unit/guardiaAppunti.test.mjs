// La guardia degli appunti (#2557): quando una copia vista nel sistema entra nella cronologia, da dove risulta venire e
// ogni quanto si guarda. Gli appunti sono finti; quelli veri li prova tests/appunti-altri-programmi.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/formeAppunti.js');
const G = require('../../src/main/services/guardiaAppunti.js');

const PROGRAMMA = { da: 'programma', incognito: false, filo: false };

function banco({ costo = 0 } = {}) {
  const b = { appunti: { tipi: [], testo: '' }, segno: false, dove: PROGRAMMA, entrate: [], orologio: 0, sveglia: null, letture: 0 };
  b.guardia = G.crea({
    foto: async () => {
      b.letture++;
      b.orologio += costo;
      const a = b.appunti;
      return { tipi: a.tipi, testo: a.testo, html: async () => a.html || '', immagine: async () => a.immagine || null };
    },
    riservati: async (f) => b.segno || !!(f && f.tipi.some((t) => G.RISERVATI.some((r) => t.includes(r)))),
    dove: () => b.dove,
    registra: async (voce, dove) => { b.entrate.push({ ...voce, da: dove.da, incognito: dove.incognito }); },
    adesso: () => b.orologio,
    fra: (fn, ms) => { b.sveglia = { fn, ms }; return () => { b.sveglia = null; }; },
  });
  b.testo = (t) => { b.appunti = { tipi: ['text/plain'], testo: t }; };
  b.passa = async () => { const s = b.sveglia; assert.ok(s, 'nessuno guarda più gli appunti'); await s.fn(); };
  b.accendi = async (scelta = 'tutti') => { b.guardia.segui(scelta); await b.guardia.guarda(); };
  b.testi = () => b.entrate.map((e) => e.text);
  return b;
}

test('una copia fatta in un altro programma entra una volta, con la sua origine; quella che c\'era già all\'avvio no', async () => {
  const b = banco();
  b.testo('di prima');
  await b.accendi();
  await b.passa();
  assert.deepEqual(b.entrate, []);
  b.testo('da fuori');
  await b.passa();
  await b.passa();
  assert.deepEqual(b.entrate.map((e) => [e.text, e.da]), [['da fuori', 'programma']]);
  b.testo('un\'altra');
  await b.passa();
  assert.deepEqual(b.testi(), ['da fuori', 'un\'altra']);
});

test('ogni segno di un gestore di password tiene fuori la copia, anche se arriva un attimo dopo il testo', async () => {
  for (const segno of ['ExcludeClipboardContentFromMonitorProcessing', 'org.nspasteboard.ConcealedType', 'org.nspasteboard.TransientType', 'x-kde-passwordManagerHint']) {
    const b = banco();
    await b.accendi();
    b.appunti = { tipi: ['text/plain', `electron application/osclipboard;format="${segno}"`], testo: 'pw' };
    await b.passa();
    assert.deepEqual(b.entrate, [], segno);
  }
  const b = banco();
  await b.accendi();
  b.appunti = { tipi: ['text/html', 'text/plain'], testo: 'pw', get html() { b.segno = true; return '<b>pw</b>'; } };
  await b.passa();
  assert.deepEqual(b.entrate, []);
});

test('ciò che scrive Filo lo registra chi lo scrive: la guardia non lo conta una seconda volta, e vede la copia dopo', async () => {
  const b = banco();
  await b.accendi();
  await b.guardia.mentreScrivo(async () => { b.testo('di Filo'); });
  await b.passa();
  assert.deepEqual(b.entrate, []);
  b.testo('dopo');
  await b.passa();
  assert.deepEqual(b.testi(), ['dopo']);
});

test('solo da Filo: gli appunti si guardano col fuoco su Filo, e ciò che viene da fuori non entra nemmeno al ritorno', async () => {
  const b = banco();
  await b.accendi('filo');
  b.testo('da fuori');
  const prima = b.letture;
  await b.passa();
  assert.equal(b.letture, prima, 'senza il fuoco non si legge niente');
  await b.guardia.fuocoPreso();
  b.dove = { da: 'sito:esempio.it', incognito: false, filo: true };
  await b.passa();
  assert.deepEqual(b.entrate, []);
  b.testo('dal sito');
  await b.passa();
  assert.deepEqual(b.entrate.map((e) => [e.text, e.da]), [['dal sito', 'sito:esempio.it']]);
});

test('lasciando Filo, la copia appena fatta resta del sito, e in incognito lo dice', async () => {
  const b = banco();
  await b.accendi();
  b.dove = { da: 'sito:esempio.it', incognito: true, filo: true };
  b.testo('copiata e via');
  const giro = b.guardia.fuocoPerso({});
  b.dove = PROGRAMMA;
  await giro;
  assert.deepEqual(b.entrate.map((e) => [e.text, e.da, e.incognito]), [['copiata e via', 'sito:esempio.it', true]]);
});

test('spenta non legge; riaccesa non prende ciò che si era copiato nel frattempo', async () => {
  const b = banco();
  await b.accendi();
  b.guardia.segui('spenta');
  assert.equal(b.sveglia, null);
  const prima = b.letture;
  b.testo('a guardia spenta');
  await b.guardia.guarda();
  assert.equal(b.letture, prima);
  await b.accendi();
  await b.passa();
  assert.deepEqual(b.entrate, []);
});

test('la pausa cresce con ciò che una lettura costa: mai sotto il secondo, al più il 2% del tempo', async () => {
  const leggera = banco({ costo: 1 });
  await leggera.accendi();
  await leggera.passa();
  assert.equal(leggera.sveglia.ms, 1000);
  const pesante = banco({ costo: 60 });
  await pesante.accendi();
  pesante.testo('x');
  await pesante.passa();
  assert.equal(pesante.sveglia.ms, 3000);
  pesante.appunti = { tipi: ['image/png'], testo: '', immagine: Buffer.from('pixel') };
  await pesante.passa();
  assert.equal(pesante.sveglia.ms, 12000);
});

test('uno screenshot entra come immagine; un foglio di calcolo, che porta anche una foto di sé, come testo', async () => {
  const b = banco();
  await b.accendi();
  b.appunti = { tipi: ['image/png'], testo: '', immagine: Buffer.from('pixel') };
  await b.passa();
  b.appunti = { tipi: ['image/png', 'text/html', 'text/plain'], testo: 'A\tB', html: '<table><tr><td>A</td><td>B</td></tr></table>', immagine: Buffer.from('foto') };
  await b.passa();
  assert.deepEqual(b.entrate.map((e) => e.type), ['image', 'text']);
  assert.equal(b.entrate[0].dataUrl, `data:image/png;base64,${Buffer.from('pixel').toString('base64')}`);
  assert.equal(b.entrate[1].text, 'A\tB');
});

test('l\'origine è il sito, mai l\'indirizzo intero della pagina', () => {
  assert.equal(G.origineDi('https://www.esempio.it/conto?id=9'), 'sito:esempio.it');
  for (const u of ['filo://editor/', 'file:///tmp/a.html', '', null]) assert.equal(G.origineDi(u), 'filo');
});
