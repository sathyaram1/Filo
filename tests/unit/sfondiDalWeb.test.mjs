// #3498 — le foto cercate per lo sfondo: solo quelle grandi quanto lo schermo, misurate sui byte dove il catalogo non lo
// dice, e la prima arriva senza aspettare le altre. Il catalogo è una risposta di Wikimedia Commons, la rete è finta.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const Web = require(join(ROOT, 'src', 'main', 'services', 'sfondiDalWeb.js'));
const { leggi } = require(join(ROOT, 'src', 'main', 'services', 'commons.js'));
const misura = { larghezza: 1920, altezza: 1080 };

test('si propone solo ciò che riempie lo schermo: niente piccole, verticali o panoramiche strette, e una foto già vista non torna', async () => {
  const foto = (nome, larghezza, altezza) => ({ immagine: nome, larghezza, altezza });
  const { voci } = await Web.raccogli([
    { cerca: async () => [foto('piccola', 1280, 720), foto('verticale', 3000, 4000), foto('striscia', 9000, 1100), foto('vista', 4000, 2500), foto('buona', 4000, 2500), foto('buona', 4000, 2500)] },
    // Il motore di ricerca non dice le misure: le danno i byte.
    { cerca: async () => [foto('web-piccola'), foto('web-buona')], daMisurare: (b) => ({ larghezza: b.length, altezza: b.length * 0.6 }) },
  ], {
    quante: 5, misura, gia: new Set(['vista']), scarica: async (u) => Buffer.alloc(u === 'web-piccola' ? 800 : 2400), copia: async (v) => v.immagine,
  });
  assert.deepEqual(voci, ['buona', 'web-buona']);
});

test('la prima immagine è pronta mentre le altre scaricano, e una che non arriva lascia il posto alla successiva', async () => {
  const passi = [];
  let sblocca;
  const lente = new Promise((ok) => { sblocca = ok; });
  const { voci } = await Web.raccogli([{ cerca: async () => ['a', 'b', 'rotta', 'c'].map((immagine) => ({ immagine, larghezza: 2000, altezza: 1200 })) }], {
    quante: 3, misura, copia: async (v) => v.immagine,
    scarica: async (u) => { if (u !== 'a') await lente; passi.push(u); return u === 'rotta' ? null : Buffer.alloc(1); },
    prima: async (v) => { passi.push(`sfondo ${v}`); sblocca(); },
  });
  assert.deepEqual(passi.slice(0, 2), ['a', 'sfondo a']);
  assert.deepEqual(voci, ['a', 'b', 'c']);
});

test('dal catalogo arrivano autore e licenza senza markup, e di un originale enorme la copia già pronta che basta allo schermo', () => {
  const v = Web.voceCommons(leggi({
    title: 'File:Lago_di_Braies.jpg',
    imageinfo: [{
      url: 'https://upload.wikimedia.org/orig.jpg', thumburl: 'https://upload.wikimedia.org/3840px.jpg', thumbwidth: 3840, width: 8000, height: 5000, mime: 'image/jpeg',
      descriptionurl: 'https://commons.wikimedia.org/wiki/File:Lago_di_Braies.jpg',
      extmetadata: { Artist: { value: '<a href="//x">Anna &amp; Co</a>' }, LicenseShortName: { value: 'CC BY-SA 4.0' } },
    }],
  }), misura);
  assert.deepEqual([v.titolo, v.autore, v.licenza, v.immagine], ['Lago di Braies', 'Anna & Co', 'CC BY-SA 4.0', 'https://upload.wikimedia.org/3840px.jpg']);
  assert.equal(Web.voceCommons(leggi({ title: 'File:x.svg', imageinfo: [{ mime: 'image/svg+xml', width: 9000, height: 5000 }] }), misura), null);
});

test('di una foto mostrata piccola in chat si riprende la misura dello schermo, poi l\'originale; di un altro sito l\'indirizzo com\'è', () => {
  const base = 'https://upload.wikimedia.org/wikipedia/commons';
  assert.deepEqual(Web.piuGrandi(`${base}/thumb/a/ab/Gatto_nero.jpg/800px-Gatto_nero.jpg`, misura), [`${base}/thumb/a/ab/Gatto_nero.jpg/1920px-Gatto_nero.jpg`, `${base}/a/ab/Gatto_nero.jpg`]);
  assert.deepEqual(Web.piuGrandi('https://foto.example/gatto.jpg', misura), ['https://foto.example/gatto.jpg']);
});
