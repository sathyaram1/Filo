import { createRequire } from 'node:module';
import { test, expect } from '../../fixtures/electron.mjs';

const require = createRequire(import.meta.url);
require('../../../src/shared/datiPersonali.js');
require('../../../src/shared/limiteFile.js');
const D = globalThis.SN_DATI_PERSONALI;
const L = globalThis.SN_LIMITE_FILE;

test('r6: date, orari e numeri di pratica non sono telefoni', () => {
  const falsi = ['Data 01.12.2026', 'Scadenza 05-12-2026', 'Orario 09.30-12.30', 'Prot. 02-2026-1184', 'Fattura n. 0123 456 789'].filter((s) => D.trova(s).some((x) => x.tipo === 'telefono'));
  expect(falsi).toEqual([]);
});

test('r6: un telefono fisso si riconosce, e si copre intero', () => {
  const letti = ['02 12 34 56 78', '0382123456'].map((s) => D.trova(`tel. ${s}`).map((x) => `tel. ${s}`.slice(x.da, x.a)).join());
  expect(letti).toEqual(['02 12 34 56 78', '0382123456']);
});

test('r7: il limite di peso scritto in italiano corrente si legge', () => {
  const mancati = ['Il file non deve essere superiore a 3 MB', 'non può eccedere i 3 MB', 'Peso consentito: 3 MB', 'Formati ammessi: JPG o PNG, 3 MB', 'Totale massimo 20 MB, 3 MB per file'].filter((s) => L.pesi(s)[0] !== 3e6);
  expect(mancati).toEqual([]);
});
