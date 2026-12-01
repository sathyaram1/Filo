import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const SHOTS = 'tests/.shots';
mkdirSync(SHOTS, { recursive: true });

const mappa = (page) => page.evaluate(() => [...document.querySelectorAll('#altro .dash-altro-griglia .dash-altro-cella')].map((c) => {
  const a = c.querySelector('.dash-altro-app'); return `${c.dataset.cella ?? '+'}:${a ? (a.dataset.id || a.id) : '-'}`;
}).filter((x) => !x.endsWith(':-')).join(' '));
const fuori = (page) => page.evaluate(() => [...document.querySelectorAll('#altroFuori [data-id], #altroFuori button')].map((n) => (n.dataset.id || '') + '/' + (n.getAttribute('aria-label') || n.textContent || '').trim().slice(0, 30)).join(' | '));
const vociMenu = async (page) => menuDi(page).locator('.sn-menu-item, .sn-menu-row-btn').evaluateAll((ns) => ns.map((n) => (n.getAttribute('aria-label') || n.title || n.textContent || '').trim()).filter(Boolean)).catch((e) => ['errore ' + e.message]);

test('esplora 2', async ({ app }) => {
  const log = [];
  await homeIntera(app);
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); w.setSize(1600, 950); });
  const page = await home(app);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(1000);
  const cella = (n) => page.locator(`#altro .dash-altro-cella[data-cella="${n}"]`);
  log.push('inizio ' + await mappa(page));
  // sposta prima su bacheca dopo averla messa in un buco
  await page.locator('#altro [data-id="bacheca"]').dragTo(cella(16));
  await page.waitForTimeout(300);
  log.push('bacheca->16 ' + await mappa(page));
  await page.locator('#altro [data-id="bacheca"]').click({ button: 'right' });
  await page.waitForTimeout(500);
  await menuDi(page).locator('.sn-menu-item, .sn-menu-row-btn', { hasText: 'Sposta prima' }).first().click().catch((e) => log.push('no sposta prima ' + e.message));
  await page.waitForTimeout(500);
  log.push('dopo sposta prima ' + await mappa(page));
  await page.keyboard.press('Escape');
  // Altro… del tasto destro
  await page.locator('#altro [data-id="perDopo"]').click({ button: 'right' });
  await page.waitForTimeout(500);
  await menuDi(page).locator('.sn-menu-item, .sn-menu-row-btn', { hasText: 'Altro' }).first().click().catch((e) => log.push('no altro ' + e.message));
  await page.waitForTimeout(500);
  log.push('perDopo altro…: ' + (await vociMenu(page)).join(' | '));
  await page.screenshot({ path: `${SHOTS}/v2781-altro.png` });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  // tasto destro sull'orologio e sulla rete
  for (const id of ['ora', 'rete']) {
    await page.locator(`#altro [data-id="${id}"]`).click({ button: 'right' });
    await page.waitForTimeout(500);
    log.push(`menu ${id}: ` + (await vociMenu(page)).join(' | '));
    await page.screenshot({ path: `${SHOTS}/v2781-menu-${id}.png` });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
  }
  // il +
  await page.locator('#altroPiu').click();
  await page.waitForTimeout(500);
  log.push('fuori vista: ' + await fuori(page));
  await page.screenshot({ path: `${SHOTS}/v2781-piu.png` });
  await page.locator('#altroPiu').click().catch(() => {});
  await page.keyboard.press('Escape');
  // trascina un'app sul +
  await page.locator('#altro [data-id="scaricamenti"]').dragTo(page.locator('#altroPiu')).catch((e) => log.push('drag su + errore ' + e.message));
  await page.waitForTimeout(500);
  log.push('dopo scaricamenti su + ' + await mappa(page));
  // trascina fuori dalla griglia (sulla chat)
  await page.locator('#altro [data-id="cronologia"]').dragTo(page.locator('#input')).catch((e) => log.push('drag su chat errore ' + e.message));
  await page.waitForTimeout(500);
  log.push('dopo cronologia su chat ' + await mappa(page) + ' input=' + JSON.stringify(await page.locator('#input').inputValue().catch(() => '?')) + ' html=' + (await page.evaluate(() => (document.querySelector('#input')?.innerHTML || '').slice(0, 200))));
  await page.screenshot({ path: `${SHOTS}/v2781-chat.png` });
  // tema scuro durante il trascinamento
  await app.evaluate(async () => { const s = await globalThis.SN_STORAGE.getSettings(); await globalThis.SN_STORAGE.saveSettings?.({ ...s, theme: 'dark' }); });
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(800);
  const da = await page.locator('#altro [data-id="perDopo"]').boundingBox();
  const a = await cella(10).boundingBox();
  await page.mouse.move(da.x + da.width / 2, da.y + da.height / 2);
  await page.mouse.down();
  await page.mouse.move(da.x + 30, da.y + 30, { steps: 5 });
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2, { steps: 10 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/v2781-scuro-durante.png` });
  await page.mouse.up();
  // finestra stretta e bassa
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); w.setSize(1000, 600); });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${SHOTS}/v2781-stretta.png` });
  log.push('stretta ' + await mappa(page));
  writeFileSync(`${SHOTS}/v2781-log2.txt`, log.join('\n'));
});
