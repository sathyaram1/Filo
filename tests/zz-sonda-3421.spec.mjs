import { test, expect } from './fixtures/electron.mjs';

async function prepara(app, shell) {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await expect.poll(() => app.windows().some((w) => w.url().startsWith('filo://newtab')), { timeout: 10_000 }).toBe(true);
  const page = app.windows().find((w) => w.url().startsWith('filo://newtab'));
  await page.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1', null, { timeout: 8_000 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Runtime.enable');
  const g = 'sonda';
  const elenco = async (proto, f) => {
    const p = (await cdp.send('Runtime.evaluate', { expression: proto, objectGroup: g })).result.objectId;
    const { objects } = await cdp.send('Runtime.queryObjects', { prototypeObjectId: p, objectGroup: g });
    const { result } = await cdp.send('Runtime.callFunctionOn', { objectId: objects.objectId, functionDeclaration: f, returnByValue: true, objectGroup: g });
    return result.value;
  };
  const misura = async (gc = 2) => {
    for (let i = 0; i < gc; i++) await cdp.send('HeapProfiler.collectGarbage');
    const m = {
      mq: await elenco('MediaQueryList.prototype', 'function () { return this.map((x) => x.media); }'),
      tele: await elenco('HTMLCanvasElement.prototype', 'function () { return this.map((x) => x.className + (x.isConnected ? "+" : "-")); }'),
    };
    await cdp.send('Runtime.releaseObjectGroup', { objectGroup: g });
    return JSON.stringify(m);
  };
  return { page, misura };
}

test('red-team', async ({ app, shell }) => {
  test.setTimeout(240_000);
  const { page, misura } = await prepara(app, shell);
  console.log('RT 0', await misura());
  for (let i = 1; i <= 40; i++) {
    await page.evaluate(() => window.SN_REDTEAM_ATTACK_UI.open());
    await expect(page.locator('.sn-rt-modal')).toBeVisible();
    await page.locator('.sn-rt-attack').fill(`tentativo ${i}`);
    if (i % 2) await page.locator('.sn-rt-cancel').click();
    else await page.locator('.sn-rt-attack').press('Escape');
    await expect(page.locator('.sn-rt-modal')).toHaveCount(0);
    if (i % 5 === 0) console.log('RT', i, await misura());
  }
  await page.waitForTimeout(3000);
  console.log('RT fine', await misura(5));
});

test('feedback', async ({ app, shell }) => {
  test.setTimeout(240_000);
  const { page, misura } = await prepara(app, shell);
  console.log('FB 0', await misura());
  for (let i = 1; i <= 40; i++) {
    await page.evaluate(() => window.SN_FEEDBACK_UI.open());
    await expect(page.locator('.sn-fb-modal')).toBeVisible();
    const box = await page.locator('.sn-fb-canvas').boundingBox();
    await page.mouse.move(box.x + 40, box.y + 40);
    await page.mouse.down();
    await page.mouse.move(box.x + 140, box.y + 90);
    await page.mouse.up();
    if (i % 3 === 0) await page.locator('.sn-fb-cancel').click();
    else if (i % 3 === 1) await page.keyboard.press('Escape');
    else await page.evaluate(() => window.SN_FEEDBACK_UI.close());
    await expect(page.locator('.sn-fb-modal')).toHaveCount(0);
    if (i % 5 === 0) console.log('FB', i, await misura());
  }
  await page.waitForTimeout(3000);
  console.log('FB fine', await misura(5));
});
