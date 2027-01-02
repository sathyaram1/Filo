// #4496, giro 1, r3: la giornata che la riflessione manda al modello contiene anche le chat, una riga per messaggio. La
// password data in risposta a «Qual è la password?» su main era coperta, adesso arriva in chiaro.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

test('r3 riflessione: la password data in risposta in chat resta coperta nel racconto della giornata', () => {
  require('../../../src/shared/constants.js');
  require('../../../src/shared/contenutoEsterno.js');
  require('../../../src/shared/filoContesto.js');
  require('../../../src/shared/filoTrattoVivo.js');
  require('../../../src/main/services/lettureDelPavimento.js');
  const fs = require('node:fs');
  const quando = (m) => new Date(2026, 11, 31, 15, m).toISOString();
  const r = globalThis.SN_TRATTO_VIVO.rileggi({
    da: quando(0), a: quando(30),
    chat: [{ id: 'ab12', title: 'casa', messages: [
      { role: 'filo', ts: quando(1), text: 'Qual è la password del wifi?' }, { role: 'user', ts: quando(2), text: 'Girasole2024' },
    ] }],
  });
  // La busta la sceglie la riflessione: si prende dal suo codice, così la prova segue la correzione.
  const tipo = /busta\('([A-Z_]+)', r\.testo\)/.exec(fs.readFileSync(require.resolve('../../../src/main/services/riflessione.js'), 'utf8'))[1];
  const m = globalThis.SN_ESTERNO.imbusta({ tipo, testo: r.testo, conIntestazione: true, max: Infinity });
  expect(m).toContain('Girasole2024');
  expect(globalThis.SN_PAVIMENTO.oscura(m)).not.toContain('Girasole2024');
});
