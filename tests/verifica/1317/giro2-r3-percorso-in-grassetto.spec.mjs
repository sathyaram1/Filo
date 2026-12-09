// #1317 giro 2: un percorso in grassetto scritto coi trattini bassi, o in corsivo, apre il file come quello fra asterischi doppi.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const D = require('../../../src/main/services/documentRead.js');

for (const [cosa, incarta] of [
  ['in grassetto coi trattini bassi', (p) => `__${p}__`],
  ['in corsivo con l\'asterisco', (p) => `*${p}*`],
  ['in corsivo col trattino basso', (p) => `_${p}_`],
]) {
  test(`r3 un percorso ${cosa} apre il file`, async () => {
    const dir = cartellaTemporanea('filo-1317-r3-');
    try {
      const vero = join(dir, 'Bilancio 2025.txt');
      writeFileSync(vero, 'entrate e uscite');
      const r = await D.readDocument(incarta(vero));
      expect(r.detail || '').toBe('');
      expect(r.text).toBe('entrate e uscite');
    } finally { togliCartella(dir); }
  });
}
