// Verifica #1875, giro 1, rilievo 1: una prova vera che nel corpo parla della sua cartella o del suo profilo
// temporaneo non si dichiara di passaggio, e la guardia delle prove usa-e-getta non deve accusarla.
import { test, expect } from '@playwright/test';
import { siDichiaraTemporanea } from '../../helpers/proveDeiGiri.mjs';

const CORPO = [
  '// la cartella temporanea del test si cancella alla fine',
  '// temp dir del test, cancellata alla fine',
  '// il profilo provvisorio dello spec non tiene i cookie',
];

for (const riga of CORPO) {
  test(`r1 prova vera: «${riga.slice(3)}» non è una dichiarazione di passaggio`, () => {
    const src = `import { test, expect } from './fixtures/electron.mjs';\n${riga}\ntest('x', () => { expect(1).toBe(1); });\n`;
    expect(siDichiaraTemporanea(src)).toBe(false);
  });
}
