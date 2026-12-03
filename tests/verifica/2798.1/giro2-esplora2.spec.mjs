// Verifica #2798.1, giro 2: esplorazione dello scorrimento dell'utente (si cancella prima del verdetto).
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

async function casaBassa(app) {
  await homeIntera(app);
  const page = await home(app);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito).setContentSize(1280, 520));
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  return page;
}

async function piuConQuattro(page) {
  for (const id of ['bacheca', 'impostazioni', 'profilo', 'cronologia']) {
    await page.locator(`#altro .dash-altro-app[data-tasto="1"][data-id="${id}"]`).first().focus();
    await page.keyboard.press('Delete');
  }
  await expect(page.locator('#altroPiu')).toHaveText(/4/);
}

test('rotella dell\'utente sulla colonna a menu aperto', async ({ app }) => {
  const page = await casaBassa(app);
  await piuConQuattro(page);
  const piu = page.locator('#altroPiu');
  await piu.click();
  await page.waitForTimeout(1000);
  const col = page.locator('#right');
  const b = await piu.boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  await page.waitForTimeout(800);
  const c = await col.boundingBox();
  const m = await menu.principale.boundingBox();
  const s0 = await col.evaluate((x) => x.scrollTop);
  await page.mouse.move(c.x + 20, c.y + 20);
  await page.mouse.wheel(0, -150);
  await page.waitForTimeout(800);
  const s1 = await col.evaluate((x) => x.scrollTop);
  const vis = await menu.principale.isVisible();
  console.log('COLONNA', JSON.stringify({ c, m, s0, s1, vis }));
  expect(s1).not.toBe(s0);
  expect(vis).toBe(false);
});

test('dito sulla colonna a menu aperto', async ({ app }) => {
  const page = await casaBassa(app);
  await piuConQuattro(page);
  const piu = page.locator('#altroPiu');
  await piu.click();
  await page.waitForTimeout(1000);
  const col = page.locator('#right');
  await page.evaluate(() => {
    window.__tocchi = 0;
    document.addEventListener('touchstart', () => { window.__tocchi++; }, true);
  });
  const b = await piu.boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  await page.waitForTimeout(800);
  const c = await col.boundingBox();
  const s0 = await col.evaluate((x) => x.scrollTop);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.synthesizeScrollGesture', { x: Math.round(c.x + 20), y: Math.round(c.y + 40), yDistance: 120, gestureSourceType: 'touch', speed: 600 });
  await page.waitForTimeout(800);
  const s1 = await col.evaluate((x) => x.scrollTop);
  const vis = await menu.principale.isVisible();
  console.log('DITO', JSON.stringify({ s0, s1, vis, tocchi: await page.evaluate(() => window.__tocchi) }));
  expect(s1).not.toBe(s0);
  expect(vis).toBe(false);
});

test('rotella dell\'utente sulla chat ferma a menu aperto', async ({ app }) => {
  await homeIntera(app);
  const page = await home(app);
  await page.evaluate(() => {
    const b = document.getElementById('bubbles');
    for (let i = 0; i < 80; i++) { const d = document.createElement('div'); d.textContent = 'riga ' + i; d.style.height = '30px'; b.appendChild(d); }
    b.scrollTop = 600;
  });
  const bolle = page.locator('#bubbles');
  const r = await bolle.boundingBox();
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  await page.waitForTimeout(600);
  const s0 = await bolle.evaluate((x) => x.scrollTop);
  await page.mouse.move(r.x + 30, r.y + 30);
  await page.mouse.wheel(0, -150);
  await page.waitForTimeout(800);
  const s1 = await bolle.evaluate((x) => x.scrollTop);
  const vis = await menu.principale.isVisible();
  console.log('CHAT', JSON.stringify({ s0, s1, vis }));
  expect(s1).not.toBe(s0);
  expect(vis).toBe(false);
});

test('dito sulla chat ferma a menu aperto', async ({ app }) => {
  await homeIntera(app);
  const page = await home(app);
  await page.evaluate(() => {
    const b = document.getElementById('bubbles');
    for (let i = 0; i < 80; i++) { const d = document.createElement('div'); d.textContent = 'riga ' + i; d.style.height = '30px'; b.appendChild(d); }
    b.scrollTop = 600;
    window.__tocchi = 0;
    document.addEventListener('touchstart', () => { window.__tocchi++; }, true);
  });
  const bolle = page.locator('#bubbles');
  const r = await bolle.boundingBox();
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  await page.waitForTimeout(600);
  const s0 = await bolle.evaluate((x) => x.scrollTop);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.synthesizeScrollGesture', { x: Math.round(r.x + 30), y: Math.round(r.y + 40), yDistance: 150, gestureSourceType: 'touch', speed: 600 });
  await page.waitForTimeout(800);
  const s1 = await bolle.evaluate((x) => x.scrollTop);
  const vis = await menu.principale.isVisible();
  console.log('DITOCHAT', JSON.stringify({ s0, s1, vis, tocchi: await page.evaluate(() => window.__tocchi) }));
  expect(s1).not.toBe(s0);
  expect(vis).toBe(false);
});
