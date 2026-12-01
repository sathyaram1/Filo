import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const SHOTS = 'tests/.shots';
mkdirSync(SHOTS, { recursive: true });

const mappa = (page) => page.evaluate(() => [...document.querySelectorAll('#altro .dash-altro-cella')].map((c) => {
  const a = c.querySelector('.dash-altro-app'); return `${c.dataset.cella ?? '+'}:${a ? (a.dataset.id || a.id) : '-'}`;
}).join(' '));
const stileVuota = (page) => page.evaluate(() => { const v = document.querySelector('#altro .dash-altro-cella.vuota'); const s = getComputedStyle(v); return `${s.borderStyle} ${s.borderColor} ${s.backgroundColor} ${s.outlineStyle} ${s.boxShadow}`; });

test('esplora', async ({ app }) => {
  const log = [];
  await homeIntera(app);
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); w.setSize(1600, 950); });
  const page = await home(app);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(1000);
  log.push('inizio ' + await mappa(page));
  log.push('vuota a riposo ' + await stileVuota(page));
  const cella = (n) => page.locator(`#altro .dash-altro-cella[data-cella="${n}"]`);
  // trascinamento a mano, a metà
  const da = await page.locator('#altro [data-id="cerca"]').boundingBox();
  const a = await cella(13).boundingBox();
  await page.mouse.move(da.x + da.width / 2, da.y + da.height / 2);
  await page.mouse.down();
  await page.mouse.move(da.x + 30, da.y + 30, { steps: 5 });
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2, { steps: 10 });
  await page.waitForTimeout(300);
  log.push('vuota durante ' + await stileVuota(page));
  await page.screenshot({ path: `${SHOTS}/v2781-durante.png` });
  await page.mouse.up();
  await page.waitForTimeout(500);
  log.push('dopo trascina cerca->13 ' + await mappa(page));
  // orologio su cella 0 (ora vuota)
  await page.locator('#altro [data-id="ora"]').dragTo(cella(0));
  await page.waitForTimeout(400);
  log.push('dopo ora->0 ' + await mappa(page));
  // scambio: impostazioni su profilo
  await page.locator('#altro [data-id="impostazioni"]').dragTo(page.locator('#altro [data-id="profilo"]'));
  await page.waitForTimeout(400);
  log.push('dopo impostazioni->profilo ' + await mappa(page));
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(800);
  log.push('dopo ricarica ' + await mappa(page));
  await page.screenshot({ path: `${SHOTS}/v2781-dopo.png` });
  // tasto destro su un'app
  await page.locator('#altro [data-id="bacheca"]').click({ button: 'right' });
  await page.waitForTimeout(600);
  const voci = await menuDi(page).locator('.sn-menu-item, .sn-menu-row-btn, .sn-menu-title, .sn-menu-row-label').evaluateAll((ns) => ns.map((n) => (n.getAttribute('aria-label') || n.title || n.textContent || '').trim()).filter(Boolean)).catch((e) => ['errore ' + e.message]);
  log.push('menu bacheca: ' + voci.join(' | '));
  await page.screenshot({ path: `${SHOTS}/v2781-menu.png` });
  writeFileSync(`${SHOTS}/v2781-log.txt`, log.join('\n'));
});
