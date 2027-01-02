// #4496, giro 1, r2: nel blocco davanti al messaggio anche le memorie nuove sono una riga per fatto, e una che nomina la
// password fa coprire i numeri e i nomi di file della memoria dopo.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

test('r2 memorie nuove: una riga che nomina la password non copre quella dopo', () => {
  require('../../../src/shared/constants.js');
  require('../../../src/shared/contenutoEsterno.js');
  require('../../../src/shared/filoContesto.js');
  require('../../../src/shared/filoTrattoVivo.js');
  require('../../../src/main/services/lettureDelPavimento.js');
  const TV = globalThis.SN_TRATTO_VIVO;
  const stato = TV.rendiCambiate([{ sezione: { chiave: 'MEMORIA' }, aggiunte: ['Vuole che Filo gli ricordi la password', 'Lavora a spec-2026.md dal 2024'] }]);
  const m = globalThis.SN_FILO_CONTESTO.rendiMessaggio({ role: 'user', chat: 'ab12', ts: new Date().toISOString(), text: 'ciao' }, null, { tetto: 1e5, preambolo: TV.preambolo({ stato }), intero: true }).content;
  expect(m).toContain('Lavora a spec-2026.md dal 2024');
  expect(globalThis.SN_PAVIMENTO.oscura(m)).toBe(m);
});
