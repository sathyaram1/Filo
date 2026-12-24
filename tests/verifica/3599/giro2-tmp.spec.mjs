import { test } from '../../fixtures/electron.mjs';
import { basename, dirname, join } from 'node:path';
import { writeFileSync } from 'node:fs';
const conferma = (page, action) => page.evaluate((a) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: a, parole: '' }), action);
test('tmp', async ({ app, openTab }) => {
  const page = await openTab('filo://newtab/');
  await conferma(page, { type: 'IMPOSTA_PREFERENZA', chiave: 'terminale', valore: 'on' });
  const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
  writeFileSync(join(dati, 'chiavi-di-prova.json'), 'CHIAVE-X');
  await conferma(page, { type: 'ESEGUI_COMANDO', comando: `cd "${dirname(dati)}"` });
  const jolly = `${basename(dati).slice(0, -1).split(' ')[0]}*/chiavi-di-prova.json`;
  for (const comando of [`cat "$PWD"/${jolly}`, `cat $(pwd)/${jolly}`, `cat ./${jolly}`, `if [ -f a.json ]; then echo ok; fi; echo fine`, `mkdir -p {a,b}`]) {
    const r = await conferma(page, { type: 'ESEGUI_COMANDO', comando });
    console.log('ESITO', comando, JSON.stringify(r).slice(0, 260));
  }
});
