// #3489 — cosa esce con una foto (posizione, dichiarazione d'origine), quali dati si trovano dalla forma, che limite si legge.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
for (const m of ['fotoMetadati', 'datiPersonali', 'limiteFile']) require(`../../src/shared/${m}.js`);
const { SN_FOTO_METADATI: M, SN_DATI_PERSONALI: D, SN_LIMITE_FILE: L } = globalThis;
const fixture = (f) => readFileSync(fileURLToPath(new URL(`../fixtures/${f}`, import.meta.url)));

test('la posizione esce solo se la si vuole; la dichiarazione «fatta con l\'AI» resta sempre', () => {
  const gps = { lat: -33.8568, lon: 151.2153 };
  const jpg = M.riscrivi(fixture('marchi/foto-gatto.jpg'), { gps, data: '2026:12:20 10:00:00', orientamento: 6 });
  const letto = M.leggi(jpg);
  assert.equal(letto.orientamento, 6);
  assert.ok(Math.abs(letto.gps.lat - gps.lat) < 1e-4 && Math.abs(letto.gps.lon - gps.lon) < 1e-4, JSON.stringify(letto));
  assert.equal(M.leggi(M.riscrivi(jpg, { orientamento: 6 })).gps, undefined);

  for (const f of ['c2pa-ufficiale-ai.jpg', 'c2pa-ufficiale-ai.png', 'chatgpt-2025-vera.png']) {
    const ai = M.leggi(fixture(`provenienza/${f}`)).ai;
    assert.match(ai || '', /trainedAlgorithmicMedia$/i, f);
    assert.equal(M.leggi(M.riscrivi(fixture(`provenienza/${f}`), { ai })).ai, ai, f);
  }
  assert.equal(M.leggi(fixture('provenienza/c2pa-ufficiale-fotocamera.jpg')).ai, undefined);
});

test('i dati personali si riconoscono dalla forma e dai conti; importi, date e numeri di fattura no', () => {
  const tipi = (t) => D.trova(t).map((d) => d.tipo);
  for (const [testo, attesi] of [
    ['Scrivi a lucia.ferrandi@example.it o chiama +39 347 555 0142', ['email', 'telefono']],
    ['CF FRRLCU85M41H501Z, tel. 06 4455 6677', ['codice fiscale', 'telefono']],
    ['IBAN IT60 X054 2811 1010 0000 0123 456 intestato a Rossi', ['IBAN']],
    ['Carta 4111 1111 1111 1111 scadenza 12/28', ['carta']],
    ['IBAN IT61 X054 2811 1010 0000 0123 456', []],
    ['Fattura 2026/1184 del 20/12/2026, totale 1.240,00 €, P.IVA 01234567890', []],
  ]) assert.deepEqual(tipi(testo), attesi, testo);
});

test('il limite scritto accanto al campo: peso e formati, senza scambiarlo per un minimo o per il totale', () => {
  const campo = (testo, accept = '') => L.daCampi([{ accept, vicini: [testo] }]);
  for (const [testo, maxByte, formati] of [
    ['Foto dell\'impianto (JPG, massimo 2 MB)', 2e6, ['image/jpeg']],
    ['Max file size: 500KB. Formati ammessi: png, jpg', 5e5, ['image/jpeg', 'image/png']],
    ['File fino a 1,5 MB', 1.5e6, []],
    ['Minimo 200 KB, massimo 5 MB', 5e6, []],
    ['In tutto massimo 20 MB', 0, []],
    ['Allega una foto', 0, []],
    ['Il file non deve essere superiore a 3 MB', 3e6, []],
    ['Il file deve essere superiore a 200 KB', 0, []],
    ['L\'allegato non può eccedere i 3 MB', 3e6, []],
    ['Peso consentito: 3 MB', 3e6, []],
    ['JPG o PNG, 3 MB', 3e6, ['image/jpeg', 'image/png']],
    ['foto.jpg 3 MB', 0, []],
    ['Totale massimo 20 MB, 3 MB per file', 3e6, []],
    ['Massimo 20 MB in totale', 0, []],
  ])assert.deepEqual(campo(testo), { maxByte, formati }, testo);
  assert.equal(L.daCampi([{ accept: '.pdf', vicini: ['massimo 2 MB'] }]), null, 'un campo che non prende foto non ha un limite per le foto');
});
