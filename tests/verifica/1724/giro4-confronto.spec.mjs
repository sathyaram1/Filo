// Verifica #1724 giro 4: il secondo annulla in Quill, sul ramo e su main.
import fs from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { nelMondoDelMenu } from '../../helpers/menuContestuale.mjs';
import { batti } from '../../helpers/tastiera.mjs';

const QUILL = fs.readFileSync('/tmp/filo-lavori/1/tests/fixtures/editori/quill.js', 'utf8');
const HTML = `<!doctype html><meta charset="utf-8">
<body style="padding:20px;font:22px sans-serif" lang="it"><div style="width:700px"><div id="m"></div></div>
<script>${QUILL}</script><script>avviaQL(document.getElementById('m'));</script></body>`;

test('Quill: secondo annulla dopo una correzione respinta', async ({ app, openTab, testServer }) => {
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.updateSettings({
      featureFlags: { spellcheck: true, spellcheckContext: false },
      correttore: { modelloErrori: false, automatica: true },
    });
  });
  const page = await testServer.openReady(openTab, HTML, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await expect.poll(() => nelMondoDelMenu(app, page, 'globalThis.SN_DIZIONARIO.sbagliata("quseta")'), { timeout: 20_000 }).toBe(true);
  const modello = async () => String(await page.evaluate(() => window.qlText())).replace(/ /g, ' ');
  await page.locator('#m .ql-editor').click();
  await batti(page, 'Non so perchè ');
  await expect.poll(modello).toBe('Non so perché ');
  await page.keyboard.press('Control+z');
  await expect.poll(modello).toBe('Non so perchè ');
  await page.keyboard.type('ok');
  await expect.poll(modello).toBe('Non so perchè ok');
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(800);
  expect(await modello()).toBe('Non so perchè ');
});
