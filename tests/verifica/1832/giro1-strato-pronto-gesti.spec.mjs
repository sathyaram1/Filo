// Verifica #1832 giro 1 — strato pronto (#1509.2, opzione 1 di D-456) coi gesti dell'utente che la spec non prova:
// selezione da tastiera, e tasto destro su una selezione fatta dal sito (che da sola non deve preparare niente).

import { test, expect } from '../../fixtures/electron.mjs';

const pagina = (n) => '<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;padding:40px;font:16px sans-serif">'
  + `<p id="frase" style="font-size:20px">Il <span id="parola">gatto${n}</span> dorme sul divano.</p></body></html>`;

async function modelloFinto(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.TRANSLATE_SELECTION]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const orig = globalThis.SN_PROVIDER_OPENROUTER;
    globalThis.SN_PROVIDER_OPENROUTER = {
      ...orig,
      streamComplete: async ({ onDelta }) => { onDelta('The cat sleeps.'); return { text: 'The cat sleeps.', usage: {} }; },
    };
  });
}

const schedaDi = `(BW, u) => { const tm = BW.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const t = tm.tabs.find((x) => { try { return x.view.webContents.getURL() === u; } catch (_) { return false; } }); return { tm, t }; }`;

// Il comando «traduci» dalla scorciatoia fino al riquadro aperto nello strato: ms, -1 se non arriva.
function traduciEMisura(app, url) {
  return app.evaluate(async ({ BrowserWindow }, u) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    const tm = win._filoTabs;
    const tab = tm.tabs.find((t) => { try { return t.view.webContents.getURL() === u; } catch (_) { return false; } });
    const wc = tab.view.webContents;
    const t0 = performance.now();
    globalThis.__filoShortcuts.dispatch('translate-selection', win);
    return new Promise((res) => {
      const iv = setInterval(() => {
        const s = tm.riquadri?.strati?.get(wc);
        if (s && s.visibile && s.aperti > 0) { clearInterval(iv); res(Math.round(performance.now() - t0)); }
        else if (performance.now() - t0 > 10_000) { clearInterval(iv); res(-1); }
      }, 2);
    });
  }, url);
}

const strato = (app, url) => app.evaluate(({ BrowserWindow }, u) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const tab = tm.tabs.find((t) => { try { return t.view.webContents.getURL() === u; } catch (_) { return false; } });
  const s = tab && tm.riquadri?.strati?.get(tab.view.webContents);
  if (!s || s.vista.webContents.isDestroyed()) return null;
  return { pronta: s.pronta, aperti: s.aperti };
}, url);

const selezionaDalSito = (p) => p.evaluate(() => {
  const r = document.createRange();
  r.selectNodeContents(document.getElementById('parola'));
  getSelection().removeAllRanges();
  getSelection().addRange(r);
});

test('selezione da tastiera: lo strato nasce prima del riquadro e il primo arriva subito', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await modelloFinto(app);
  // Confronto: senza nessun gesto dell'utente (selezione fatta dal sito) il primo riquadro aspetta la nascita dello strato.
  const freddo = await testServer.openReady(openTab, pagina('freddo'));
  await selezionaDalSito(freddo);
  await freddo.waitForTimeout(800);
  expect(await strato(app, freddo.url()), 'una selezione del sito non prepara lo strato').toBeNull();
  const msFreddo = await traduciEMisura(app, freddo.url());

  const p = await testServer.openReady(openTab, pagina('tastiera'));
  const box = await p.locator('#parola').boundingBox();
  await p.mouse.click(box.x + 1, box.y + box.height / 2);
  expect(await strato(app, p.url()), 'un clic senza selezione non prepara').toBeNull();
  await p.keyboard.down('Shift');
  for (let i = 0; i < 6; i++) await p.keyboard.press('ArrowRight');
  await p.keyboard.up('Shift');
  expect((await p.evaluate(() => String(getSelection()))).length).toBeGreaterThan(3);
  await expect.poll(async () => (await strato(app, p.url()))?.pronta, { timeout: 5_000 }).toBe(true);
  const msCaldo = await traduciEMisura(app, p.url());
  console.log(`[verifica 1832] primo riquadro senza gesto: ${msFreddo} ms; dopo selezione da tastiera: ${msCaldo} ms`);
  expect(msCaldo).toBeGreaterThan(0);
  expect(msCaldo, `primo riquadro dopo la selezione in ${msCaldo} ms (senza gesto ${msFreddo})`).toBeLessThan(200);
});

test('tasto destro su una selezione: il menu prepara lo strato, chiuso il menu il riquadro arriva subito', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await modelloFinto(app);
  const p = await testServer.openReady(openTab, pagina('destro'));
  await selezionaDalSito(p);
  await p.waitForTimeout(500);
  expect(await strato(app, p.url())).toBeNull();
  const box = await p.locator('#parola').boundingBox();
  await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
  await expect.poll(async () => (await strato(app, p.url()))?.pronta, { timeout: 5_000 }).toBe(true);
  await p.keyboard.press('Escape');
  await selezionaDalSito(p);
  const ms = await traduciEMisura(app, p.url());
  console.log(`[verifica 1832] primo riquadro dopo il tasto destro: ${ms} ms`);
  expect(ms).toBeGreaterThan(0);
  expect(ms).toBeLessThan(200);
});
