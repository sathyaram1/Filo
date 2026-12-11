// #3076 giro 2 — «1:20-2:05: Il momento clou» è il modo più comune di scrivere un momento con titolo: la clip va
// tagliata, non rifiutata dicendo che «2:05:» non è un tempo.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/i18n.js');
const C = require('../../../src/main/services/clipVideo.js');

test('r1 un titolo dopo i due punti o la virgola, attaccati alla fine, non rompe il tempo', () => {
  for (const riga of ['1:20-2:05: Il momento clou', '0:45 - 1:10: Battuta', '1:20-2:05, titolo', '1:20–2:05: 🎉 Festa']) {
    const r = C.normalizza([riga]);
    expect(r.frase, riga).toBeUndefined();
    expect(r.pezzi && r.pezzi[0] && [r.pezzi[0].da, r.pezzi[0].a].map(Math.round), riga).toEqual(riga.startsWith('0:45') ? [45, 70] : [80, 125]);
    expect(r.pezzi[0].titolo, riga).not.toBe('');
  }
});
