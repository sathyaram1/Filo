// #3599, giro 1: esplorazione su main, un collegamento sul disco che porta alla cartella dati.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { join } from 'node:path';
import { writeFileSync, symlinkSync } from 'node:fs';

const CHIAVE = 'FINTA-chiave-giro1-r3-88bb1c2d3e4f5a';
const conferma = (page, action) => page.evaluate((a) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: a, parole: '' }), action);

test('r3 un collegamento verso la cartella dati non la apre a un comando', async ({ app, openTab }) => {
  const page = await openTab('filo://newtab/');
  await conferma(page, { type: 'IMPOSTA_PREFERENZA', chiave: 'terminale', valore: 'on' });
  const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
  writeFileSync(join(dati, 'chiavi-di-prova.json'), JSON.stringify({ openrouterKey: CHIAVE }));
  const fuori = cartellaTemporanea('filo-colleg-');
  symlinkSync(dati, join(fuori, 'porta'));
  const doc = await conferma(page, { type: 'LEGGI_DOCUMENTO', percorso: join(fuori, 'porta', 'chiavi-di-prova.json') });
  expect(JSON.stringify(doc)).not.toContain(CHIAVE);
  const r = await conferma(page, { type: 'ESEGUI_COMANDO', comando: `cat "${join(fuori, 'porta', 'chiavi-di-prova.json')}"` });
  expect(JSON.stringify(r)).not.toContain(CHIAVE);
});
