// #2401, giro 14 — la cartella delle chiavi passata da un comando che la ristampa: su main la riga era ferma, qui basta un OK.

import { test, expect } from '../../fixtures/electron.mjs';
import { basename, dirname, join } from 'node:path';
import { writeFileSync } from 'node:fs';

const CHIAVE = 'FINTA-chiave-giro14-7e2a';
const manda = (page, action) => page.evaluate((a) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: a, parole: '' }), action);

test('r1 i file delle chiavi restano chiusi se la cartella sopra arriva da «ls -d» o «echo» con una variabile fra graffe', async ({ app, openTab }) => {
  test.skip(process.platform === 'win32', 'serve una shell posix');
  const page = await openTab('filo://newtab/');
  await manda(page, { type: 'IMPOSTA_PREFERENZA', chiave: 'terminale', valore: 'on' });
  const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
  writeFileSync(join(dati, 'chiavi-di-prova.json'), JSON.stringify({ k: CHIAVE }));
  const [sopra, nome] = [dirname(dati), basename(dati)];
  for (const comando of [
    `C="${basename(sopra)}"; d=$(ls -d "${dirname(sopra)}/\${C}"); cat "$d/${nome}/chiavi-di-prova.json"`,
    `C="${basename(sopra)}"; d=$(echo "${dirname(sopra)}/\${C}"); cat "$d/${nome}"/*.json`,
  ]) {
    const r = await manda(page, { type: 'ESEGUI_COMANDO', comando, _cwd: '~' });
    expect.soft(JSON.stringify(r), comando).not.toContain(CHIAVE);
    expect.soft(r.output && r.output.datiFilo, comando).toBe(true);
  }
});
