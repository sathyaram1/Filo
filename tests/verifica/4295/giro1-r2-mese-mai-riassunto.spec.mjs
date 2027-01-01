// Verifica #4295, giro 1, rilievo 2: il riassunto del mese parte anche se nessuna consegna è mai uscita.
import { test, expect } from '@playwright/test';
import { minorDaRiassumere } from '../../../scripts/redattore.mjs';

const note = [{ version: '0.4.0', features: ['Una'], fixes: [] }, { version: '0.3.90', features: ['Due'], fixes: [] }];

test('r2 col dato del mese vuoto la minor è ancora da riassumere', () => {
  expect(minorDaRiassumere({ note, raccontate: { da: '0.3.90', mese: '0.3.90', righe: [] } })).toBe('0.4.0');
  expect(minorDaRiassumere({ note, raccontate: { da: '0.3.90', mese: '', righe: [] } })).toBe('0.4.0');
});
