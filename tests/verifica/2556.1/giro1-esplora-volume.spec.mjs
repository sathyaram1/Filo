import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

test('voce del computer nel + dopo la disposizione di partenza', async ({ app }) => {
  test.setTimeout(60_000);
  await homeIntera(app);
  const page = await home(app);
  await page.reload();
  const menu = menuDi(page);
  const ora = page.locator('#altro .dash-altro-griglia.vista > .dash-altro-cella [data-id="ora"]');
  await expect(ora.first()).toBeVisible({ timeout: 10_000 });
  const s = await ora.first().boundingBox(); const t = await page.locator('#altroPiu').boundingBox();
  await page.mouse.move(s.x + 20, s.y + 20); await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(s.x + 20 + (t.x + 30 - s.x - 20) * i / 8, s.y + 20 + (t.y + 30 - s.y - 20) * i / 8);
  await page.mouse.up(); await page.waitForTimeout(500);
  console.log('ora in vista', await ora.count(), 'più', await page.locator('#altroPiu').innerText());
  await page.locator('#altroPiu').click({ button: 'right' });
  const v = menu.locator('.sn-menu-row-btn[aria-label^="Disposizione di partenza"], .sn-menu-row-btn[aria-label^="Rimetti le carte"]');
  await page.waitForTimeout(300);
  console.log('la voce c\'è', await v.count());
  if (!(await v.count())) return;
  await v.hover(); console.log('nome', await menu.nome.innerText());
  await v.click(); await page.waitForTimeout(700);
  console.log('dopo: ora in vista', await ora.count(), 'più', await page.locator('#altroPiu').innerText());
});

test('combinazioni prese intere in sequenza', async ({ app, openTab }) => {
  await app.evaluate(async () => { await globalThis.__filoHandlers.applySettingsUpdate({ combinazioni: { share: 'Alt+J', translate: 'G I' } }, { scelta: true }); });
  const pref = await openTab('filo://preferences/preferences.html#sec-scorciatoie');
  const riga = pref.locator('#scorciatoieFilo [data-combinazione="share"]');
  for (const seq of [['g', 'i'], ['g', 'Control+t'], ['g', 'F5']]) {
    await riga.locator('.sc-tasti').click();
    for (const k of seq) await pref.keyboard.press(k);
    await pref.waitForTimeout(200);
    console.log(seq.join(' '), '|', (await riga.innerText()).replace(/\n+/g, ' '));
    await pref.waitForTimeout(1600);
    console.log('   poi', (await riga.innerText()).replace(/\n+/g, ' '));
    await pref.keyboard.press('Escape');
  }
});
