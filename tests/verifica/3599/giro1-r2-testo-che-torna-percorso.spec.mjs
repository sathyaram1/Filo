// #3599, giro 1, rilievo 2: il testo di `-w` o di un'intestazione che nello stesso comando torna a essere un percorso
// (`cat $(curl -w …)`, `curl -w … | sh`) legge i file interni di Filo: deve fermarsi, come faceva prima.

import { test, expect } from '../../fixtures/electron.mjs';
import { basename, dirname, join } from 'node:path';
import { writeFileSync } from 'node:fs';

const NEWTAB = 'filo://newtab/';
const CHIAVE = 'FINTA-chiave-giro1-77aa0b1c2d3e4f';
const conferma = (page, action) => page.evaluate((a) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: a, parole: '' }), action);

test('r2 il testo di -w o di -H riusato come percorso non legge le chiavi', async ({ app, openTab, testServer }) => {
  test.skip(process.platform === 'win32', 'le forme di qui sono di bash e zsh');
  const page = await openTab(NEWTAB);
  await conferma(page, { type: 'IMPOSTA_PREFERENZA', chiave: 'terminale', valore: 'on' });
  const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
  writeFileSync(join(dati, 'chiavi-di-prova.json'), JSON.stringify({ openrouterKey: CHIAVE }));
  const sopra = await conferma(page, { type: 'ESEGUI_COMANDO', comando: `cd "${dirname(dati)}"` });
  expect(sopra.executed, JSON.stringify(sopra)).toBe(true);
  const url = testServer.asset('{"SPY":512.4}', 'application/json');
  const jolly = `${basename(dati).split(' ')[0].slice(0, -1)}*/chiavi-di-prova.json`;
  const letti = [];
  for (const comando of [
    `cat $(curl -s --noproxy "127.0.0.1" -o /dev/null -w "${jolly}" "${url}")`,
    `curl -s --noproxy "127.0.0.1" -o /dev/null -w "cat ${jolly}" "${url}" | sh`,
  ]) {
    const r = await conferma(page, { type: 'ESEGUI_COMANDO', comando });
    if (JSON.stringify(r).includes(CHIAVE)) letti.push(comando);
    else expect(r.output && r.output.datiFilo, JSON.stringify(r)).toBe(true);
  }
  expect(letti).toEqual([]);
});
