// Verifica #1883, giro 2: leggere self o parent costa quanto in Chrome, anche mentre il documento cambia.
import { test, expect } from '../../fixtures/electron.mjs';
import { guardiaAccesa } from '../../helpers/guardia.mjs';

async function setFpMode(openTab, mode) {
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="fp-mode"]', { timeout: 8_000 });
  await sec.locator(`input[name="fp-mode"][value="${mode}"]`).check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
}

async function protettaPoiOff(openTab, testServer, probe) {
  const page = await testServer.openReady(openTab, '<title>FP_ON</title><p>ok</p>');
  await page.waitForFunction(guardiaAccesa, null, { timeout: 8_000 });
  const on = await page.evaluate(probe);
  await setFpMode(openTab, 'off');
  await page.goto(testServer.html('<title>FP_OFF</title><p>ok</p>'));
  await page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 8_000 });
  expect(await page.evaluate(guardiaAccesa)).toBe(false);
  const off = await page.evaluate(probe);
  return { on, off };
}

// Su main: circa 10 ms il ciclo che cambia il documento, 3 ms le letture semplici.
function tempi() {
  const box = document.createElement('div'); document.body.appendChild(box);
  for (let i = 0; i < 3000; i++) box.appendChild(document.createElement('span'));
  for (let i = 0; i < 5; i++) document.body.appendChild(document.createElement('iframe'));
  let t = performance.now();
  for (let i = 0; i < 2000; i++) { box.appendChild(document.createElement('b')); if (!self.document || parent !== window) break; }
  const mutando = performance.now() - t;
  t = performance.now();
  let n = 0;
  for (let i = 0; i < 200000; i++) if (self) n++;
  return { mutando: Math.round(mutando), letture: Math.round(performance.now() - t), n };
}

test('r2 leggere self e parent non rallenta la pagina, con la protezione accesa e con Off', async ({ openTab, testServer }) => {
  const { on, off } = await protettaPoiOff(openTab, testServer, tempi);
  for (const [stato, r] of [['accesa', on], ['Off', off]]) {
    expect.soft(r.n).toBe(200000);
    expect.soft(r.mutando, `${stato}: 2000 letture mentre il documento cresce`).toBeLessThan(100);
    expect.soft(r.letture, `${stato}: 200.000 letture di self`).toBeLessThan(100);
  }
});
