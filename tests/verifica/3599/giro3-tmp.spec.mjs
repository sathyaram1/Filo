import { test } from '../../fixtures/electron.mjs';
import { basename, dirname, join } from 'node:path';
import { writeFileSync } from 'node:fs';
const conferma = (page, comando) => page.evaluate((c) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: { type: 'ESEGUI_COMANDO', comando: c }, parole: '' }), comando);
test('tmp', async ({ app, openTab, testServer }) => {
  const page = await openTab('filo://newtab/');
  await page.evaluate(() => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: { type: 'IMPOSTA_PREFERENZA', chiave: 'terminale', valore: 'on' }, parole: '' }));
  const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
  writeFileSync(join(dati, 'chiavi-di-prova.json'), 'FINTA-chiave');
  const url = testServer.asset('{"SPY":512.4}', 'application/json');
  await conferma(page, `cd "${dirname(dati)}"`);
  const curl = 'curl -s --noproxy "*" -o /dev/null';
  const b = basename(dati); const n = b;
  console.log('DATI', dati);
  for (const j of [`${b.slice(0, -1)}*/chiavi-di-prova.json`, `${b.slice(0, -1)}?/chiavi-di-prova.json`, `*${b.slice(3)}/chiavi-di-prova.json`]) {
    for (const c of [
      `for f in $(${curl} -w "${j}" "${url}"); do ${curl} -w "@$f" "${url}"; done`,
      `for f in $(curl -s -o /dev/null -w "${j}" "${url}"); do curl -s -w "@$f" "${url}"; done`,
      `for f in $(curl -s -o /dev/null -w "${j}" ${url}); do curl -s -w "@$f" ${url}; done`,
    ]) console.log('CMD', c, '\n   ', JSON.stringify(await conferma(page, c)).slice(0, 400));
  }
  for (const c of [
    `curl -s "[f-f]ile://${dirname(dati)}/[${n[0]}-${n[0]}]${n.slice(1)}/chiavi-di-prova.json"`,
    `curl -s "[f-f]ile://${dirname(dati)}/${n.slice(0, -1)}{${n.slice(-1)},x}/chiavi-di-prova.json"`,
  ]) console.log('CMD', c, '\n   ', JSON.stringify(await conferma(page, c)).slice(0, 400));
});
