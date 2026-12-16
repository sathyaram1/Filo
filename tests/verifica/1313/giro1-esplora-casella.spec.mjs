// #1313 giro 1, esplorazione: a finestra stretta la casella della home non perde spazio per il livello (#530.4, punto 2).
import { test, expect } from '../../fixtures/electron.mjs';

test('la casella della home a 700 pixel', async ({ app }) => {
  let win = null;
  await expect.poll(() => {
    win = app.windows().find((w) => w.url().startsWith('filo://newtab')) || null;
    return Boolean(win);
  }, { timeout: 10_000 }).toBe(true);
  await win.waitForLoadState('domcontentloaded');
  await expect(win.locator('#input')).toBeVisible({ timeout: 8_000 });
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) w.setSize(700, 800); });
  await win.waitForTimeout(800);
  await win.locator('#input').fill('Una domanda abbastanza lunga da andare su due righe nella casella della home, per vedere dove va a capo');
  await win.waitForTimeout(300);
  const m = await win.evaluate(() => {
    const i = document.querySelector('#input');
    const r = i.getBoundingClientRect();
    const box = i.closest('form, .composer, .input-wrap, .home-input, div');
    const b = box.getBoundingClientRect();
    return { vw: innerWidth, input: Math.round(r.width), contenitore: Math.round(b.width), html: box.outerHTML.slice(0, 400) };
  });
  console.log(JSON.stringify(m));
  await win.screenshot({ path: 'tests/.shots/1313-casella-700.png' });
  expect(m.input).toBeGreaterThan(m.vw * 0.4);
});
