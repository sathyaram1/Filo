import { copyFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test, expect } from '../../fixtures/electron.mjs';
import * as A from './aiuti.mjs';

const apri = (app, file) => app.evaluate(({ BrowserWindow }, url) => {
  BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(url, { fileDelComputer: true });
}, pathToFileURL(file).href);

test('r6: una foto che non si legge lo dice finché resta aperta', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  const file = join(A.cartella(), 'vuota.jpg');
  writeFileSync(file, '');
  await apri(app, file);
  await expect.poll(() => A.lettori(app).length, { timeout: 15_000 }).toBe(1);
  const p = A.lettori(app)[0];
  await p.waitForTimeout(12_000);
  await p.screenshot({ path: `${A.SHOTS}/giro2-r6.png` });
  expect(await p.evaluate(() => document.body.innerText)).toMatch(/non (?:sono riuscito|riesco|si (?:apre|legge))/i);
});

test('r7: una foto HEIC dell’iPhone dice cosa fare', async ({ app, openTab, avvisi }) => {
  const casa = await openTab('filo://newtab/');
  const file = join(A.cartella(), 'iphone.heic');
  copyFileSync(join(A.PROV, 'xmp-ai.heic'), file);
  await apri(app, file);
  await casa.waitForTimeout(4000);
  const vista = await avvisi().catch(() => null);
  const testi = await Promise.all([...app.windows()].map((w) => w.evaluate(() => `${location.href.slice(0, 60)} :: ${document.body.innerText.slice(0, 400)}`).catch(() => '')));
  if (vista) testi.push(await vista.evaluate(() => document.body.innerText).catch(() => ''));
  console.log(testi.join('\n---\n'));
  await casa.screenshot({ path: `${A.SHOTS}/giro2-r7.png` });
  expect(testi.join('\n')).toMatch(/HEIC|JPG/);
});
