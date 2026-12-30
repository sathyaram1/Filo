import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/guardianoStatico.js');
require('../../../src/shared/datiPersonali.js');

for (const testo of ['4111111111111111 12/27', '411111111111111112/27']) {
  test(`r4 in una cattura «${testo}» è fra le cose da coprire`, () => {
    expect(globalThis.SN_DATI_PERSONALI.trova(testo).map((x) => x.tipo)).toContain('carta');
  });
}
