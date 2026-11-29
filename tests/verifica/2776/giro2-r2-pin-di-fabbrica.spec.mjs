// #2776 giro 2 — nominare il PIN di fabbrica nella stessa frase non deve scoprire il PIN vero dell'utente scritto dopo.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/guardianoStatico.js');
require('../../../src/shared/urlExfil.js');
const R = require('../../../src/main/services/correttoreRiservati.js');

test('r2 il PIN vero accanto a quello di fabbrica resta coperto', () => {
  for (const t of [
    "il pin di fabbrica era 0000 ma l'ho cambiato in 4821",
    "il pin di fabbrica era 0000, poi l'ho cambiato in 4821",
    'pin di fabbrica 0000, il mio 4821',
    'il pin di fabbrica era 0000; ora il mio è 4821',
  ]) expect(R.oscura(t), t).not.toContain('4821');
});
