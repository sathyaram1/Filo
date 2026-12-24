// #3599 giro 4 — scaricare le quotazioni e tirarne fuori quello che serve, col terminale nella cartella che contiene quella
// di Filo: il testo del filtro (jq, awk, sed) e un `${…}` non semplice sono codice, non percorsi, e il comando deve partire.

import { test, expect } from '../../fixtures/electron.mjs';
import { dirname } from 'node:path';

const conferma = (page, action) => page.evaluate((a) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: a, parole: '' }), action);
const DATI = '{"data":{"options":[{"option":"SPY1","bid":2},{"option":"SPY2","bid":4}]}}';

async function terminaleSopraIDati(app, page) {
  await conferma(page, { type: 'IMPOSTA_PREFERENZA', chiave: 'terminale', valore: 'on' });
  const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
  const r = await conferma(page, { type: 'ESEGUI_COMANDO', comando: `cd "${dirname(dati)}"` });
  expect(r.executed, JSON.stringify(r)).toBe(true);
}

const SCARICA = 'curl -s --noproxy "127.0.0.1"';
const CASI = [
  ['due campi per riga con jq', (u) => `${SCARICA} "${u}" | jq -r '.data.options[] | "\\(.option) \\(.bid)"'`, /SPY1 2/],
  ['una media con jq', (u) => `${SCARICA} "${u}" | jq '.data.options | map(.bid) | add / length'`, /^3/],
  ['una divisione con awk', (u) => `${SCARICA} "${u}" | awk 'NR>0 {s+=length($1)} END {print s/NR}'`, /^\d+/],
  ['una riga per voce con sed', (u) => `${SCARICA} "${u}" | sed 's/},{/},\\n{/g'`, /SPY2/],
  ['un gettone facoltativo in un\'intestazione', (u) => `${SCARICA} -H "Authorization: Bearer \${GETTONE_PROVA:-}" -H "Accept: */*" "${u}"`, /SPY1/],
];

for (const [nome, comando, esce] of CASI) {
  test(`r1 ${nome}`, async ({ app, openTab, testServer }) => {
    test.skip(process.platform === 'win32', 'le forme di qui sono di bash e zsh');
    const page = await openTab('filo://newtab/');
    await terminaleSopraIDati(app, page);
    const r = await conferma(page, { type: 'ESEGUI_COMANDO', comando: comando(testServer.asset(DATI, 'application/json')) });
    expect(r.executed, JSON.stringify(r)).toBe(true);
    expect(String(r.output.stdout).trim()).toMatch(esce);
  });
}
