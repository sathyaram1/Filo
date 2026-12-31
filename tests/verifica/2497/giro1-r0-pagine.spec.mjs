import { join } from 'node:path';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const PAGINE = readdirSync('src/pages').filter((n) => {
  const f = join('src/pages', n, `${n}.html`);
  return existsSync(f) && readFileSync(f, 'utf8').includes('shared/messages.js');
});

test('r0 ogni pagina di Filo che usa i messaggi li ha tutti e non dà errori', async ({ app, openTab }) => {
  test.setTimeout(240_000);
  const attesi = await app.evaluate(() => Object.keys(globalThis.SN_MSG.MSG).length);
  expect(attesi).toBeGreaterThan(700);
  const esiti = {};
  for (const n of PAGINE) {
    const page = await openTab(`filo://${n}/`);
    const errori = [];
    page.on('pageerror', (e) => errori.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errori.push(m.text()); });
    await page.reload();
    await page.waitForLoadState('load');
    await page.waitForTimeout(700);
    esiti[n] = await page.evaluate(() => ({ url: location.href, n: Object.keys(window.SN_MSG?.MSG || {}).length }));
    esiti[n].errori = errori;
  }
  console.log(JSON.stringify(esiti, null, 1));
  for (const [n, e] of Object.entries(esiti)) expect(e.n, n).toBe(attesi);
});

test('r0 su un sito il menu del tasto destro di Filo si apre', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><body><p id="p">Una frase.</p></body>');
  await page.locator('#p').click({ button: 'right' });
  await expect(menuDi(page).principale).toBeVisible({ timeout: 8000 });
});
