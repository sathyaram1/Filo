// Verifica #2373 giro 1, rilievo 2: quando il disco ferma la registrazione, lo spazio tenuto da parte deve bastare a
// salvare quello che il riquadro offre di serie (schermo e telecamera insieme).

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/registrazione.js');
const R = globalThis.SN_REGISTRAZIONE;
const MB = 1024 * 1024;

test('r2 con schermo e telecamera lunghi, la fermata scatta prima che non ci sia più posto per salvarli tutti e due', () => {
  // Una mezz'ora: lo schermo a 4 Mbit/s, la telecamera a 1,5 Mbit/s.
  const scritti = { schermo: 900 * MB, telecamera: 340 * MB, microfono: 30 * MB };
  const tutto = R.piano({ schermo: true, microfono: true, telecamera: true }, { schermo: true, microfono: true, telecamera: true });
  const daSalvare = tutto.file.reduce((s, f) => s + scritti[f.sorgente], 0);
  // Spazio libero appena sotto quello che serve per salvare schermo e telecamera.
  const liberi = daSalvare - 10 * MB;
  expect(R.disco({ liberi, scritti, byteAlSecondo: 0 }).stato).toBe('ferma');
});
