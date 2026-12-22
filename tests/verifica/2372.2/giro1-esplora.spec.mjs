// Esplorazione del giro 1 (si cancella prima della critica).
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

const SHOTS = 'tests/.shots';
mkdirSync(SHOTS, { recursive: true });

async function casa(app) {
  await homeIntera(app);
  const page = await home(app);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  return page;
}

test('r2 chat accanto: cerca nel filo', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await homeIntera(app);
  await modelloFinto(app, [{ text: 'RISPOSTA' }]);
  await testServer.openReady(openTab, '<!doctype html><title>p</title><p>ciao</p>');
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
    globalThis.__filoShortcuts.dispatch('open-help-sidebar', win);
  });
  let chat = null;
  await expect.poll(() => { chat = app.windows().find((p) => p.url().includes('accanto=1')) || null; return !!chat; }, { timeout: 10_000 }).toBe(true);
  await expect(chat.locator('#input')).toBeVisible({ timeout: 8000 });
  await chat.locator('#input').fill('cerca nel filo orche');
  await chat.keyboard.press('Enter');
  await chat.waitForTimeout(1500);
  const s = await chat.evaluate(() => ({ campo: document.getElementById('input').value, bolle: [...document.querySelectorAll('.dash-bubble')].map((n) => n.innerText), cercaVista: !!document.getElementById('cercaFilo').offsetParent, fuoco: document.activeElement && document.activeElement.id }));
  console.log('ACCANTO', JSON.stringify(s));
  await chat.keyboard.type('zz');
  console.log('ACCANTO2', await chat.evaluate(() => document.getElementById('input').value));
  await chat.screenshot({ path: `${SHOTS}/v-accanto.png` });
  expect(s.cercaVista || s.bolle.length > 0).toBe(true);
});

test('esc dopo clic al centro', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await casa(app);
  await modelloFinto(app, [{ text: 'Le orche cacciano in **branco**.' }]);
  await page.locator('#input').fill('dimmi delle orche');
  await page.keyboard.press('Enter');
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'Le orche cacciano' });
  await expect(bolla).toBeVisible({ timeout: 10_000 });
  await page.locator('#altro .dash-altro-app[data-id="cerca"]').click();
  await page.keyboard.type('orche');
  await expect(page.locator('.dash-cerca-msg').first()).toBeVisible();
  console.log('RIGHE', JSON.stringify(await page.locator('.dash-cerca-titolo').allTextContents()));
  await bolla.click();
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(200);
  console.log('FRECCIA', await page.locator('.dash-cerca-voce.scelta').count(), await page.evaluate(() => document.activeElement.className));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  console.log('ESC', await page.locator('#cercaFilo').isVisible());
});

test('frasi', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await casa(app);
  for (const f of ['cerca nel filo le orche con un riassunto', 'cerca nel filo le spese e dividile per mese', 'cerca nel filo le orche e continua la conversazione', 'cerca nel filo le orche e vedi se c\'è una data', 'cerca nel filo le orche e descrivile', 'cerca nel filo le orche e scopri quando ne parlavo']) {
    await modelloFinto(app, [{ text: 'OK' }]);
    await page.locator('#input').fill(f);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(900);
    console.log('FRASE', f, JSON.stringify(await page.evaluate(() => ({ ricerca: !!document.getElementById('cercaFilo').offsetParent, q: document.getElementById('cercaInput').value, chat: document.getElementById('input').value, res: document.getElementById('cercaRisultati').innerText.slice(0, 120) }))));
    if (await page.locator('#cercaInput').isVisible()) { await page.locator('#cercaInput').focus(); await page.keyboard.press('Escape'); }
  }
});
