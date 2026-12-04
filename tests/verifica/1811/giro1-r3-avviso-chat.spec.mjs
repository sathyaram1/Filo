// Giro 1 di #1811, rilievo 3: aggiunta da chat una categoria che nessun elenco conosce, col riconoscimento delle pagine
// spento, Filo non deve promettere di riconoscerla pagina per pagina.
import { createRequire } from 'node:module';
import { test, expect } from '@playwright/test';

const require = createRequire(import.meta.url);

test('r3 riconoscimento delle pagine spento: l\'avviso in chat non promette il riconoscimento pagina per pagina', () => {
  require('../../../src/shared/categorieSiti.js');
  require('../../../src/shared/preferences.js');
  const attuali = { security: { siteBlock: { categorie: [], categoriePagine: false } } };
  const r = globalThis.SN_PREF.buildPreferencePartial('categorie_bloccate', 'aggiungi violenza', { attuali });
  expect(r.costo).toBe(1);
  expect(r.avviso).toContain('violenza');
  expect(r.avviso).not.toContain('pagina per pagina');
});
