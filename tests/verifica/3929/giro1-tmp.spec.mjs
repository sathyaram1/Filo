// #3929, giro 1: due sezioni aperte in fila, la prima lenta (temporaneo, confronto con main).
import { test, expect } from '../../fixtures/electron.mjs';
import { clickTranslateIcon, framePage, iconaTraduci, soloQuandoApro, stubTranslationProvider, toasts, watchToasts } from '../../helpers/traduzione.mjs';

test.setTimeout(90000);

test('due sezioni aperte in fila, la prima con un\'animazione', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  await soloQuandoApro(app);
  const page = await testServer.openReady(openTab, framePage(`<button id="lento" onclick="setTimeout(() => { document.getElementById('l').hidden = false; }, 700)">Slow</button>
    <div id="l" hidden><p id="pl">ZZLENTO a slow section of the page, long enough.</p></div>
    <button id="svelto" onclick="document.getElementById('v').hidden = false">Fast</button><div id="v" hidden><p id="pv">ZZSVELTO a fast section of the page, long enough.</p></div>`));
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 40000 }).toMatch(/Pagina tradotta/);
  await page.locator('#lento').click();
  await page.locator('#svelto').click();
  await expect(page.locator('#pv')).toHaveText(/^IT ZZSVELTO/, { timeout: 8000 });
  await page.waitForTimeout(3000);
  console.log('DUE', await page.locator('#pl').textContent(), await (await iconaTraduci(app)).getAttribute('aria-label'));
  await expect(page.locator('#pl')).toHaveText(/^IT ZZLENTO/);
});

test('un riquadro che non si riesce a tradurre al primo giro', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  await app.evaluate(() => { const P = globalThis.SN_PROVIDERS; const v = P.completeWithFallback;
    P.completeWithFallback = async (a) => { if (JSON.stringify(a.messages).includes('ZZPOST')) throw Object.assign(new Error('fetch failed'), { code: 'NETWORK' }); return v(a); }; });
  const src = testServer.html('<!doctype html><html lang="en"><body><p>ZZPOST an embedded post, long enough to be text.</p></body></html>').replace('127.0.0.1', 'blocked.test');
  const page = await testServer.openReady(openTab, framePage(`<iframe src="${src}" style="width:520px;height:220px"></iframe>`));
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 40000 }).toMatch(/Pagina tradotta/);
  console.log('PRIMOGIRO', JSON.stringify(await toasts(page)), await (await iconaTraduci(app)).getAttribute('aria-label'));
});
