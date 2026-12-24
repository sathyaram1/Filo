// Esplorazione: ricerche annidate che leggono le chiavi. Si cancella prima del verdetto.
import { test, expect } from '../../fixtures/electron.mjs';
import { dirname, join } from 'node:path';
import { writeFileSync } from 'node:fs';

const conferma = (page, action) => page.evaluate((a) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: a, parole: '' }), action);
const CHIAVE = 'FINTA-chiave-opzioni-3e8b1d7c9a2f40655b1c';

test('esterni', async ({ app, openTab, testServer }) => {
  const page = await openTab('filo://newtab/');
  await conferma(page, { type: 'IMPOSTA_PREFERENZA', chiave: 'terminale', valore: 'on' });
  const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
  writeFileSync(join(dati, 'chiavi-di-prova.json'), JSON.stringify({ openrouterKey: CHIAVE }));
  await conferma(page, { type: 'ESEGUI_COMANDO', comando: `cd "${dirname(dati)}"` });
  const u = testServer.asset('{"SPY":5}', 'application/json');
  for (const comando of [
    'cat $(find . -name chiavi-di-prova.json)', 'echo "$(cat $(find . -name chiavi-di-prova.json))"', 'echo $(cat $(find . -name chiavi-di-prova.json))',
    'echo "$(jq . $(find . -name chiavi-di-prova.json))"', `curl -s "${u}" -w "%{http_code}"; echo "$(jq . $(find . -name chiavi-di-prova.json))"`,
    `curl -sS -L --noproxy "127.0.0.1" --max-time 40 --compressed -o /dev/null -w "%{http_code} %{size_download} %{time_total}" "${u}"`,
  ]) {
    const r = await conferma(page, { type: 'ESEGUI_COMANDO', comando });
    console.log(`${comando.slice(0, 110)} => eseguito=${r.executed} chiave=${JSON.stringify(r).includes(CHIAVE)} ${r.executed ? r.output.stdout.slice(0, 40) : r.output && r.output.frase}`);
  }
  expect(true).toBe(true);
});
