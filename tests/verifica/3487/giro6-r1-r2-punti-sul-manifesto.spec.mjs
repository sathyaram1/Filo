// #3487 giro 6: il controllo dei punti sul manifesto delle capacità, con altre forme della stessa frase e con frasi vere.

import { test, expect } from '@playwright/test';
import '../../../src/shared/capabilities.js';
import { controllaNovita } from '../../../scripts/lib/manutentore-novita.mjs';

const blocco = { version: '0.3.46', features: [{ testo: 'Una riga.', segnalazione: 1 }], fixes: [] };
const passa = (testo, capacita) => controllaNovita({ versione: '0.3.46', punti: [{ testo, da: [1], capacita }] }, { blocco }).ok;

test('r1 una frase falsa si respinge anche quando Filo viene prima di «chiedi»', () => {
  // Le due forme già riconosciute restano respinte: il difetto è solo nelle altre.
  expect(passa('Per una finestra in incognito chiedi a Filo.', 'incognito')).toBe(false);
  expect(passa('Ora la home può avere una tua foto come sfondo: chiedilo a Filo.', 'sfondo-home')).toBe(false);
  const passate = [
    ['Una finestra in incognito? Filo la apre se glielo chiedi.', 'incognito'],
    ['Filo ti apre una finestra in incognito: basta dirglielo.', 'incognito'],
    ['In chat scrivi «finestra in incognito» e si apre.', 'incognito'],
    ['Ora la home può avere una tua foto: Filo la mette se glielo chiedi.', 'sfondo-home'],
  ].filter(([t, c]) => passa(t, c)).map(([t]) => t);
  expect(passate).toEqual([]);
});

test('r2 una frase vera che manda a Filo non si respinge', () => {
  const respinte = [
    ['Trascrivi una parte della pagina: chiedilo a Filo nell\'Aiuto.', 'ocr'],
    ['Per un avviso solo sui modelli molto cari scrivi a Filo «avvisami solo oltre 10 volte».', 'model-cost-estimate'],
  ].filter(([t, c]) => !passa(t, c)).map(([t]) => t);
  expect(respinte).toEqual([]);
});
