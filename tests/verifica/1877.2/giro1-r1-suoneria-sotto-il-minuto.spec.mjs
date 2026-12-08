// Verifica #1877.2 giro 1, rilievo 1: una suoneria chiesta in secondi sotto il minuto non si legge in modo coerente.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const require = createRequire(import.meta.url);
require(join(ROOT, 'src/shared/tabColor.js'));
require(join(ROOT, 'src/shared/constants.js'));
require(join(ROOT, 'src/shared/preferences.js'));
const chiedi = (v) => globalThis.SN_PREF.buildPreferencePartial('durata suoneria', v, {});

test('r1 venti secondi di suoneria: Filo non risponde con un numero che l’utente non ha detto', () => {
  const r = chiedi('20 secondi');
  const detto = r && (r.rifiuto || r.label) || '';
  expect(detto, 'l’utente ha detto 20 secondi, non 0 minuti').not.toMatch(/\b0 minuti\b/);
});

test('r1 sotto il minuto la stessa richiesta ha la stessa risposta: 20 e 30 secondi', () => {
  const venti = chiedi('20 secondi');
  const trenta = chiedi('30 secondi');
  expect(Boolean(venti && venti.partial), `20 s: ${JSON.stringify(venti)}`).toBe(Boolean(trenta && trenta.partial));
});
