// Verifica di #1724, giro 1, rilievo 1: nella casella Slate (Discord) un secondo annulla, dopo aver respinto la
// correzione e scritto ancora, rimette la correzione respinta invece di togliere solo l'ultima cosa scritta.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '../../fixtures/electron.mjs';
import { nelMondoDelMenu } from '../../helpers/menuContestuale.mjs';
import { batti } from '../../helpers/tastiera.mjs';

const EDITORI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'editori');
const PAGINA = `<!doctype html><meta charset="utf-8"><body style="padding:20px;font:22px sans-serif" lang="it">
<div id="m" style="width:700px;min-height:80px"></div>
<script>${fs.readFileSync(path.join(EDITORI, 'slate.js'), 'utf8')}</script><script>avviaSL(document.getElementById('m'))</script></body>`;

test('r1 nella casella Slate il secondo annulla toglie quello scritto dopo, non rimette la correzione respinta', async ({ app, openTab, testServer }) => {
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.updateSettings({
      featureFlags: { spellcheck: true, spellcheckContext: false },
      correttore: { modelloErrori: false, automatica: true },
    });
  });
  const page = await testServer.openReady(openTab, PAGINA, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await expect.poll(() => nelMondoDelMenu(app, page, 'globalThis.SN_DIZIONARIO.sbagliata("quseta")'), { timeout: 20_000 }).toBe(true);
  const testo = () => page.evaluate(() => window.slText().replace(/ /g, ' '));
  await page.locator('#m [contenteditable="true"]').click();
  await batti(page, 'Non so perchè ');
  await expect.poll(testo).toBe('Non so perché ');
  await page.keyboard.press('Control+z');
  await expect.poll(testo).toBe('Non so perchè ');
  await page.keyboard.type('ok');
  await expect.poll(testo).toBe('Non so perchè ok');
  await page.keyboard.press('Control+z');
  await expect.poll(testo).not.toBe('Non so perchè ok');
  await page.waitForTimeout(300);
  expect(await testo()).not.toContain('perché');
  expect(await testo()).toContain('perchè');
});
