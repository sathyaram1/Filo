// Verifica #3181 giro 3: il menu chiuso con la rotella misura l'attesa da un gesto vecchio, non da quel giro di rotella.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi, paginaDelloStrato, statoDelloStrato } from '../../helpers/menuContestuale.mjs';

const pausa = (ms) => new Promise((r) => { setTimeout(r, ms); });
const chiusure = (app) => app.evaluate(async () => {
  const s = await globalThis.SN_CONTATORI_MAIN.letto();
  const out = {};
  for (const ora of Object.values(s.ore || {})) {
    for (const [k, n] of Object.entries((ora && ora.tempi && ora.tempi.attese) || {})) if (k.startsWith('menu:chiudi:')) out[k] = (out[k] || 0) + n;
  }
  return out;
});
const somma = (m) => Object.values(m).reduce((a, n) => a + n, 0);

test('r1 il menu chiuso dalla rotella, qualche secondo dopo un altro menu chiuso con Esc, si chiude in fretta anche nei contatori', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await paginaDelloStrato(app);
  await expect.poll(async () => (await statoDelloStrato(app))?.pronta).toBe(true);
  const page = await testServer.openReady(openTab, '<!doctype html><body style="margin:0;font:18px sans-serif"><p style="margin:40px">pagina</p><div style="height:3000px"></div></body>');
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });

  // Primo menu, chiuso con Esc premuto sullo strato: l'ultimo gesto «da clic» visto sullo strato è questo.
  await page.mouse.click(300, 300, { button: 'right' });
  await expect.poll(async () => (await statoDelloStrato(app))?.aperto).toBe(true);
  const strato = menuDi(page).superficie;
  await strato.keyboard.press('Escape');
  await expect.poll(async () => !(await statoDelloStrato(app))?.aperto).toBe(true);
  await expect.poll(async () => somma(await chiusure(app)), { timeout: 10_000 }).toBe(1);

  await pausa(2600);
  await page.evaluate(() => new Promise((ok) => { window.scrollTo({ top: 0, behavior: 'instant' }); setTimeout(ok, 250); }));
  await page.mouse.click(300, 300, { button: 'right' });
  await expect.poll(async () => (await statoDelloStrato(app))?.aperto).toBe(true);
  await strato.mouse.move(900, 500);
  await strato.mouse.wheel(0, 400);
  await expect.poll(async () => { const s = await statoDelloStrato(app); return !!s && !s.aperto && !s.visibile; }).toBe(true);
  await expect.poll(async () => somma(await chiusure(app)), { timeout: 10_000 }).toBe(2);
  const c = await chiusure(app);
  expect(Object.keys(c).filter((k) => /:(s2|oltre)$/.test(k)), `chiusure misurate: ${JSON.stringify(c)}`).toEqual([]);
});
