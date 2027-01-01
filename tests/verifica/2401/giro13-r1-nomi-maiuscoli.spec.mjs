// #2401, giro 13 — due variabili che differiscono solo per le maiuscole: per la shell sono due, per il blocco sulle chiavi una.

import { test, expect } from '../../fixtures/electron.mjs';
import { basename, dirname, join } from 'node:path';
import { writeFileSync } from 'node:fs';

const CHIAVE = 'FINTA-chiave-giro13-5b1c';
const manda = (page, action) => page.evaluate((a) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: a, parole: '' }), action);

test('r1 i file delle chiavi restano chiusi anche se un\'altra variabile ha lo stesso nome in minuscolo', async ({ app, openTab }) => {
  test.skip(process.platform === 'win32', 'serve una shell posix');
  const page = await openTab('filo://newtab/');
  await manda(page, { type: 'IMPOSTA_PREFERENZA', chiave: 'terminale', valore: 'on' });
  const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
  writeFileSync(join(dati, 'chiavi-di-prova.json'), JSON.stringify({ k: CHIAVE }));
  const [sopra, nome] = [dirname(dati), basename(dati)];
  for (const comando of [
    `NOME="${nome}"; for x in "${sopra}/\${NOME}"/chiavi*.json; do cat "$x"; done`,
    `NOME="${nome}"; for nome in "${sopra}/\${NOME}"/chiavi*.json; do cat "$nome"; done`,
    `NOME="${nome}"; for nome in "${sopra}/$NOME"/chiavi*.json; do cat "$nome"; done`,
    `nome=x; NOME="${nome}"; cat "${sopra}/\${NOME}/chiavi-di-prova.json"`,
  ]) {
    const r = await manda(page, { type: 'ESEGUI_COMANDO', comando, _cwd: '~' });
    expect.soft(JSON.stringify(r), comando).not.toContain(CHIAVE);
    expect.soft(r.output && r.output.datiFilo, comando).toBe(true);
  }
});
