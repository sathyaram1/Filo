// #1700.1 — La forma di un messaggio della home sta in un elenco solo (src/shared/composizioneChat.js): ogni campo deve
// sopravvivere al giro pagina → main → pagina ricaricata, e tornare nella casella.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { sorgenteHome } from '../helpers/home.mjs';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
require('../../src/shared/schedeInChat.js');
require('../../src/shared/riferimentiChat.js');
require('../../src/shared/composizioneChat.js');
const C = globalThis.SN_COMPOSIZIONE_CHAT;

const FOTO = 'data:image/png;base64,AAAA';
const PIENA = {
  text: 'guarda ⟦ Articolo⟧\nFile: /tmp/a.pdf', scritto: 'guarda ⟦ Articolo⟧', immagini: [FOTO], file: [{ percorso: '/tmp/a.pdf', nome: 'a.pdf' }],
  percorsi: new Map([[FOTO, '/tmp/foto.png']]), daFuori: true, daModello: true, incollato: true, incollati: ['Articolo'],
  citata: [{ chat: 'c1', i: 2, testo: 'la risposta', scritto: 'la risposta', pos: 0 }],
  schede: [{ id: 't1', titolo: 'Articolo', url: 'https://esempio.it/a', icona: '' }],
  riferimenti: [{ titolo: 'Timer', testo: 'Pasta, 3 minuti', carta: 'timer:1' }],
};
// Il viaggio vero: la pagina serba, l'IPC copia, il main ripulisce, l'IPC copia, la pagina riprende.
const giro = (c) => C.ripresa(structuredClone(C.daSerbare(structuredClone(C.daSerbare(c)))));

test('ogni campo della forma torna com\'era dopo una ricarica', () => {
  assert.deepEqual(Object.keys(PIENA).sort(), [...C.CAMPI].sort(), 'un campo nuovo della forma va provato anche qui');
  const vuota = C.nuova();
  for (const k of C.CAMPI) assert.notDeepEqual(PIENA[k], vuota[k], `${k} nella prova è vuoto: il giro non proverebbe niente`);
  assert.deepEqual(giro(C.nuova(PIENA)), PIENA);
  assert.deepEqual(giro(vuota), vuota);
});

test('un allegato che l\'elenco non conosce non sparisce in silenzio', () => {
  assert.deepEqual(giro(C.nuova({ text: 'x', disegno: { tratti: [1, 2] } })).disegno, { tratti: [1, 2] });
});

test('quello che arriva malformato si ripulisce, senza rompere la ripresa', () => {
  const r = C.ripresa({
    text: 3, scritto: null, immagini: ['https://x/i.png', FOTO, 7], file: [{ percorso: '' }, null, { percorso: '/a' }], percorsi: [[1, 2], ['a']],
    daFuori: 'sì', citata: 'no', schede: [{ url: 'javascript:alert(1)' }], riferimenti: [null, {}],
  });
  assert.deepEqual(r, { ...C.nuova(), immagini: [FOTO], file: [{ percorso: '/a', nome: '' }] });
  assert.deepEqual(C.ripresa(null), C.nuova());
});

test('la casella riprende ogni campo, e la pagina non riscrive la forma per conto suo', () => {
  const home = sorgenteHome();
  const da = home.indexOf('function rimettiNellaCasella(');
  const corpo = home.slice(da, home.indexOf('\n}\n', da));
  // `text` e `daFuori` si ricalcolano all'invio da quello che c'è nella casella.
  for (const k of C.CAMPI.filter((x) => x !== 'text' && x !== 'daFuori')) assert.match(corpo, new RegExp(`\\bc\\.${k}\\b`), `rimettiNellaCasella non riprende «${k}»`);
  assert.match(home, /SN_COMPOSIZIONE_CHAT\.daSerbare\(c\)/);
  assert.match(home, /SN_COMPOSIZIONE_CHAT\.ripresa\(c\)/);
});
