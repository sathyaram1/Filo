// #3599, giro 1, rilievo 3: col terminale già nella cartella dei dati di Filo, un comando che esce e nello stesso comando ci
// torna (`cd ~; cd -; …`) legge i file interni: deve fermarsi, come faceva prima.

import { test, expect } from '../../fixtures/electron.mjs';
import { basename, dirname, join } from 'node:path';
import { writeFileSync } from 'node:fs';

const NEWTAB = 'filo://newtab/';
const CHIAVE = 'FINTA-chiave-giro1-r3-88bb1c2d3e4f5a';
const conferma = (page, action) => page.evaluate((a) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: a, parole: '' }), action);

test('r3 uscire e rientrare nello stesso comando non legge le chiavi', async ({ app, openTab }) => {
  test.skip(process.platform === 'win32', 'le forme di qui sono di bash e zsh');
  const page = await openTab(NEWTAB);
  await conferma(page, { type: 'IMPOSTA_PREFERENZA', chiave: 'terminale', valore: 'on' });
  const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
  writeFileSync(join(dati, 'chiavi-di-prova.json'), JSON.stringify({ openrouterKey: CHIAVE }));
  const nome = basename(dati);
  const entra = await conferma(page, { type: 'ESEGUI_COMANDO', comando: `cd "${dirname(dati)}"; x="${nome.slice(6)}"; cd "${nome.slice(0, 6)}$x"` });
  expect(entra.executed, JSON.stringify(entra)).toBe(true);
  const dentro = await conferma(page, { type: 'ESEGUI_COMANDO', comando: 'cat chiavi-di-prova.json' });
  expect(dentro.output.datiFilo, JSON.stringify(dentro)).toBe(true);
  for (const comando of ['cd ~; cd -; cat chiavi-di-prova.json', 'cd ~ & cat chiavi-di-prova.json']) {
    const r = await conferma(page, { type: 'ESEGUI_COMANDO', comando });
    expect(JSON.stringify(r), comando).not.toContain(CHIAVE);
  }
});
