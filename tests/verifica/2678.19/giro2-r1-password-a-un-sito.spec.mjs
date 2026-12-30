// #2678.19, giro 2 — il nome dell'app o del sito dopo «la password a …», e dopo «in …» fuori dalle richieste di aiuto già lette.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
for (const m of ['guardianoStatico', 'urlExfil', 'riservatiNelTesto', 'pavimento']) require(`../../../src/shared/${m}.js`);
const P = globalThis.SN_PAVIMENTO;

for (const t of ['come mettere la password a WhatsApp', 'devo mettere la password a TikTok, come faccio?', 'come metto la password a iPhone?',
  'come cambio la password a iCloud?', 'devo cambiare la password a PosteID', 'cambiare password a eBay', 'come mettere il pin a WhatsApp',
  'quando cambio la password in PayPal mi dà errore', 'cambiami la password in GitHub', 'come cambio la password in amazon.it?']) {
  test(`r1 il posto dove si cambia la password arriva al modello e alla ricerca: «${t}»`, () => { expect(P.oscura(t)).toBe(t); });
}
