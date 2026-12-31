// #1318.3 — se un file: o un data: rifiutato da Chromium era un'apertura dell'utente lo dicono i segnali di Chromium e
// il clic vero, mai una ricerca nella pagina: un riquadro, un'immagine, un suono, una richiesta non sono aperture.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { eApertura, stessoIndirizzo } = require('../../src/main/services/aperturaRifiutata.js');

const U = 'file:///tmp/conto.pdf';
const RADICE = 'A1';

test('una navigazione della pagina intera verso il file è un\'apertura, anche da un collegamento dentro un componente', () => {
  const segni = { radice: RADICE, navigazioni: [{ frameId: RADICE, url: U }] };
  assert.equal(eApertura({ url: U, fonte: 'security', script: false }, segni), true);
  assert.equal(eApertura({ url: U, fonte: 'security', script: true }, segni), true);
});

test('la navigazione di un riquadro non è un\'apertura, nemmeno da script o con un collegamento cliccato', () => {
  const segni = { radice: RADICE, navigazioni: [{ frameId: 'B2', url: U }], collegamenti: [U] };
  assert.equal(eApertura({ url: U, fonte: 'security', script: true }, segni), false);
});

test('un riquadro nato dopo il clic col file dentro non è un\'apertura; una finestra aperta da script sì', () => {
  assert.equal(eApertura({ url: U, fonte: 'security', script: true, firma: '13:530:14' }, { radice: RADICE, riquadri: ['13:530:14'] }), false);
  assert.equal(eApertura({ url: U, fonte: 'security', script: true, firma: '18:622:16' }, { radice: RADICE }), true);
  // #1871: lo stesso clic che aggiunge un riquadro qualunque (statistiche) e apre il file in una finestra resta un'apertura.
  assert.equal(eApertura({ url: U, fonte: 'security', script: true, firma: '18:622:16' }, { radice: RADICE, riquadri: ['13:530:14'] }), true);
});

test('un suono o un video presi da un file partono dopo il clic, senza pila: non sono aperture', () => {
  assert.equal(eApertura({ url: U, fonte: 'security', script: false }, { radice: RADICE }), false);
});

test('un collegamento al file cliccato davvero che apre una scheda nuova è un\'apertura', () => {
  assert.equal(eApertura({ url: U, fonte: 'security', script: false }, { radice: RADICE, collegamenti: [U] }), true);
  assert.equal(eApertura({ url: U, fonte: 'security', script: false }, { radice: RADICE, collegamenti: ['file:///tmp/altro.pdf'] }), false);
});

test('immagini, sfondi e richieste (registro «javascript») non sono mai aperture', () => {
  for (const segni of [{ radice: RADICE }, { radice: RADICE, collegamenti: [U] }]) {
    assert.equal(eApertura({ url: U, fonte: 'javascript', script: true }, segni), false);
  }
});

test('senza indirizzo, o senza sapere qual è la pagina intera, non nasce nessun avviso', () => {
  assert.equal(eApertura({ url: '', fonte: 'security', script: true }, { radice: RADICE }), false);
  assert.equal(eApertura({ url: U, fonte: 'security', script: false }, { radice: '', navigazioni: [{ frameId: RADICE, url: U }] }), false);
  assert.equal(eApertura(null, {}), false);
});

test('un indirizzo lungo accorciato da Chromium col «...» è lo stesso', () => {
  const lungo = `data:text/html,${'x'.repeat(3000)}`;
  const accorciato = `${lungo.slice(0, 1022)}...${lungo.slice(-1022)}`;
  assert.equal(stessoIndirizzo(lungo, accorciato), true);
  assert.equal(stessoIndirizzo('file:///a', 'file:///b'), false);
  assert.equal(stessoIndirizzo('', ''), false);
});
