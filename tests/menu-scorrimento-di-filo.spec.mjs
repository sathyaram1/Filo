// #2798.1 — il menu del tasto destro resta mentre Filo fa scorrere da solo (la chat che segue la risposta), anche
// quando l'utente preme una sua voce; lo scorrimento col dito dell'utente lo chiude ancora.
import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from './helpers/chatFinta.mjs';
import { homeIntera } from './helpers/tastiHome.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

async function casaBassa(app) {
  await homeIntera(app);
  const page = await home(app);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito).setContentSize(1280, 520));
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#input')).toBeVisible({ timeout: 10_000 });
  return page;
}

async function tastoDestroNellaChat(page) {
  const r = await page.locator('#bubbles').boundingBox();
  const punto = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  await page.mouse.move(punto.x, punto.y);
  await page.mouse.click(punto.x, punto.y, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  return { menu, punto };
}

test('la chat che segue la risposta: premere una voce del menu non lo fa sparire, e la voce riceve il clic', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await casaBassa(app);
  await modelloFinto(app, [{ text: 'x' }]);
  // Un modello che scrive a lungo, una riga ogni 80 ms: la chat scorre da sola per seguirlo.
  await app.evaluate(() => {
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta }) => {
      let tutto = '';
      for (let i = 1; i <= 150; i++) {
        const pezzo = `Riga numero ${i} della risposta lunga.\n\n`;
        tutto += pezzo;
        try { onDelta && onDelta(pezzo); } catch (_) {}
        await new Promise((r) => setTimeout(r, 80));
      }
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: tutto, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
    };
  });
  try {
    await chiedi(page, 'scrivimi una risposta lunga');
    await expect.poll(() => page.locator('#bubbles').evaluate((b) => b.scrollTop), { timeout: 15_000 }).toBeGreaterThan(50);
    const { menu } = await tastoDestroNellaChat(page);
    await page.waitForTimeout(700);
    await expect(menu.principale).toBeVisible();

    const voce = menu.primaVoce;
    const b = await voce.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(250);
    // Mentre il dito è sulla voce la chat continua a scorrere da sola: il menu resta, e la voce riceve il clic.
    await expect(menu.principale).toBeVisible();
    await voce.evaluate((v) => { window.__voceCliccata = false; v.addEventListener('click', () => { window.__voceCliccata = true; }, { once: true }); });
    await page.mouse.up();
    await expect.poll(() => page.evaluate(() => window.__voceCliccata)).toBe(true);
  } finally {
    await ripristina(app);
  }
});

test('lo scorrimento col dito sulla chat chiude il menu', async ({ app }) => {
  const page = await casaBassa(app);
  const lunga = Array.from({ length: 60 }, (_, i) => `Riga ${i + 1} della risposta.`).join('\n\n');
  await modelloFinto(app, [{ text: lunga }]);
  try {
    await chiedi(page, 'scrivimi una risposta lunga');
    await expect(page.getByText('Riga 60 della risposta.')).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => page.locator('#bubbles').evaluate((b) => b.scrollTop)).toBeGreaterThan(50);
    const { menu } = await tastoDestroNellaChat(page);
    await page.waitForTimeout(300);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    const prima = await page.locator('#bubbles').evaluate((b) => b.scrollTop);
    // Il dito sulla chat accanto al menu, che si apre a destra del punto del tasto destro.
    const r = await page.locator('#bubbles').boundingBox();
    await page.evaluate(() => { window.__tocchi = []; for (const t of ['touchstart', 'touchmove', 'wheel', 'scroll']) window.addEventListener(t, (e) => window.__tocchi.push(t + ':' + e.isTrusted), true); });
    const x = Math.round(r.x + 30), y0 = Math.round(r.y + r.height / 2);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
    for (let i = 1; i <= 10; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 + i * 20 }] });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(300);
    console.log('TOCCHI', JSON.stringify(await page.evaluate(() => window.__tocchi.slice(0, 20))), await page.locator('#bubbles').evaluate((b) => b.scrollTop));
    expect(await page.locator('#bubbles').evaluate((b) => b.scrollTop)).toBeLessThan(prima);
    await expect(menu.principale).toBeHidden();
  } finally {
    await ripristina(app);
  }
});
