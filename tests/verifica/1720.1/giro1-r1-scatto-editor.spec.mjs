// Verifica #1720.1, giro 1: nell'Editor uno scatto di Ctrl+rotella vale un passo dei tasti anche quando lo scatto
// non misura 100 (Linux: deltaY 53 con wheelDeltaY 120), come sulle pagine dove la regola comune lo riconosce.

import { test, expect } from '../../fixtures/electron.mjs';

async function scattiSinteticiNelFoglio(page, deltaY, quanti) {
  return page.evaluate(({ deltaY, quanti }) => {
    const doc = document.getElementById('doc');
    const r = doc.getBoundingClientRect();
    const valori = [];
    for (let i = 0; i < quanti; i++) {
      const e = new WheelEvent('wheel', {
        bubbles: true, cancelable: true, ctrlKey: true, deltaY, deltaMode: 0,
        clientX: r.left + 50, clientY: r.top + 50,
      });
      Object.defineProperty(e, 'wheelDeltaY', { value: -120 });
      doc.dispatchEvent(e);
      valori.push(doc.style.zoom);
    }
    return valori;
  }, { deltaY, quanti });
}

test('r1 Editor: cinque scatti di rotella da 53 (Linux) danno gli stessi valori di cinque Ctrl-', async ({ openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(1500);
  const foglio = () => page.evaluate(() => document.getElementById('doc').style.zoom);
  const tasti = [];
  for (let i = 0; i < 5; i++) {
    const prima = await foglio();
    await page.keyboard.press('Control+Minus');
    await expect.poll(foglio).not.toBe(prima);
    tasti.push(await foglio());
  }
  await page.keyboard.press('Control+0');
  await expect.poll(foglio).toBe('');
  const rotella = await scattiSinteticiNelFoglio(page, 53, 5);
  expect(rotella).toEqual(tasti);
});

test('pizzico lento nel foglio', async ({ openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(1500);
  const v = await page.evaluate(() => {
    const doc = document.getElementById('doc');
    const r = doc.getBoundingClientRect();
    for (let i = 0; i < 30; i++) {
      doc.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -3, clientX: r.left + 50, clientY: r.top + 50 }));
    }
    return { zoom: doc.style.zoom, sn: typeof window.SN_ZOOM };
  });
  expect(v).toEqual({ zoom: '', sn: 'object' });
});
