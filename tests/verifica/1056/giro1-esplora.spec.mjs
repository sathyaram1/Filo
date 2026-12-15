// Verifica #1056 giro 1: il sito non vede niente del menu, lo strato guasto si ricrea e il tasto destro rifunziona,
// il microfono non si apre alla pagina dopo un clic su un'altra voce.

import { test, expect } from '../../fixtures/electron.mjs';
import { createRequire } from 'node:module';
import { menuDi, paginaDelloStrato, statoDelloStrato } from '../../helpers/menuContestuale.mjs';

const { MONDO } = createRequire(import.meta.url)('../../../src/preload/mondo-esente.js');

const OSSERVA = `
  window.entrati = [];
  const descrivi = (el) => el.tagName + ' ' + [...el.attributes].map((a) => a.name + '=' + a.value).join(' ')
    + (el.tagName === 'STYLE' ? ' ' + el.textContent.slice(0, 200) : '');
  new MutationObserver((lista) => {
    for (const m of lista) {
      if (m.type === 'attributes') { window.entrati.push('ATTR ' + m.attributeName + ' su ' + m.target.tagName); continue; }
      for (const n of m.addedNodes) {
        if (n.nodeType !== 1) continue;
        window.entrati.push(descrivi(n));
        for (const d of n.querySelectorAll('*')) window.entrati.push(descrivi(d));
      }
    }
  }).observe(document, { childList: true, subtree: true, attributes: true });
`;

const SITO = `<!doctype html><html><head><script>${OSSERVA}</script></head><body style="margin:0;font:18px sans-serif">
  <p id="testo" style="position:absolute;left:80px;top:40px">Un testo qualunque da scegliere</p>
  <a id="link" href="https://example.com/x" style="position:absolute;left:80px;top:100px">un collegamento</a>
  <input id="campo" value="testo nel campo" style="position:absolute;left:80px;top:160px;width:300px">
  <div id="ed" contenteditable="true" style="position:absolute;left:80px;top:220px;width:300px;height:40px">scrivibile qui</div>
  <img id="img" alt="quadrato" style="position:absolute;left:80px;top:290px;width:60px;height:60px"
    src="data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='60' height='60'><rect width='60' height='60' fill='red'/></svg>">
</body></html>`;

const delMenu = (entrati) => entrati.filter((e) => /sn-|filo/i.test(e));

function dalContent(app, codice) {
  return app.evaluate(({ BrowserWindow }, { mondo, codice }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    return tm.tabs.find((t) => t.id === tm.activeId).view.webContents.executeJavaScriptInIsolatedWorld(mondo, [{ code: codice }]);
  }, { mondo: MONDO, codice });
}

async function apri(app, openTab, testServer, html = SITO) {
  const page = await testServer.openReady(openTab, html);
  await paginaDelloStrato(app);
  await expect.poll(async () => (await statoDelloStrato(app))?.pronta).toBe(true);
  await page.evaluate(() => { window.entrati = []; });
  return page;
}

async function chiudi(app, page) {
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await statoDelloStrato(app))?.aperto).toBe(false);
}

test('esplora: tasto destro su testo scelto, collegamento, campo, scrivibile, immagine, Maiusc+F10: niente nel documento', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await apri(app, openTab, testServer);
  const casi = [
    async () => { await page.locator('#testo').selectText(); await page.locator('#testo').click({ button: 'right' }); },
    async () => page.locator('#link').click({ button: 'right' }),
    async () => { await page.locator('#campo').click(); await page.locator('#campo').click({ button: 'right' }); },
    async () => { await page.locator('#ed').click(); await page.locator('#ed').click({ button: 'right' }); },
    async () => page.locator('#img').click({ button: 'right' }),
    async () => { await page.locator('#campo').focus(); await page.keyboard.press('Shift+F10'); },
  ];
  const visti = [];
  for (const [i, caso] of casi.entries()) {
    await caso();
    const menu = menuDi(page);
    await expect(menu.principale, `caso ${i}`).toBeVisible();
    await menu.primaVoce.hover();
    await chiudi(app, page);
    visti.push(...delMenu(await page.evaluate(() => window.entrati)).map((e) => `caso ${i}: ${e}`));
  }
  expect(visti).toEqual([]);
});

test('esplora2: chi è il pezzo data-sn-ui nello scrivibile', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer);
  await page.locator('#ed').click();
  await page.waitForTimeout(800);
  const dopoClic = await page.evaluate(() => window.entrati.slice());
  await page.evaluate(() => { window.entrati = []; });
  await page.locator('#ed').click({ button: 'right' });
  await expect(menuDi(page).principale).toBeVisible();
  await page.waitForTimeout(800);
  const dopoDestro = await page.evaluate(() => window.entrati.slice());
  const chi = await dalContent(app, `JSON.stringify((globalThis.SN_FILO_UI.aperti ? globalThis.SN_FILO_UI.aperti() : []).map((el) => {
    let dentro = '';
    try { const r = globalThis.SN_FILO_UI.ombra ? globalThis.SN_FILO_UI.ombra(el) : el.shadowRoot; dentro = r ? r.innerHTML.slice(0, 600) : el.innerHTML.slice(0, 600); } catch (e) { dentro = 'err ' + e.message; }
    return { tag: el.tagName, cls: el.className, id: el.id, dentro, testo: el.textContent.slice(0, 100) };
  }))`);
  console.log('DOPO CLIC', JSON.stringify(dopoClic.map((e) => e.slice(0, 80))));
  console.log('DOPO DESTRO', JSON.stringify(dopoDestro.map((e) => e.slice(0, 80))));
  console.log('APERTI', chi);
  await chiudi(app, page);
  await page.waitForTimeout(500);
  const dopoChiuso = await dalContent(app, `JSON.stringify((globalThis.SN_FILO_UI.aperti ? globalThis.SN_FILO_UI.aperti() : []).length)`);
  console.log('APERTI DOPO CHIUSO', dopoChiuso);
});

test('esplora: lo strato morto si ricrea e il tasto destro dopo apre il menu; la pagina non vede niente', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await apri(app, openTab, testServer);
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.strato.vista.webContents.forcefullyCrashRenderer();
  });
  await page.waitForTimeout(1500);
  await page.locator('#testo').click({ button: 'right' });
  await page.waitForTimeout(3000);
  let aperto = (await statoDelloStrato(app))?.aperto;
  if (!aperto) {
    // L'utente riprova.
    await page.mouse.click(10, 10);
    await page.locator('#testo').click({ button: 'right' });
    await expect.poll(async () => (await statoDelloStrato(app))?.aperto, { timeout: 10_000 }).toBeTruthy();
  }
  expect(delMenu(await page.evaluate(() => window.entrati))).toEqual([]);
});

test('esplora: lo strato bloccato dà l\'avviso, e al secondo tasto destro il menu si apre', async ({ app, avvisi, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await apri(app, openTab, testServer);
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.strato.vista.webContents.executeJavaScript('for(;;){}').catch(() => {});
  });
  await page.waitForTimeout(300);
  await page.locator('#testo').click({ button: 'right' });
  await expect((await avvisi()).locator('.shell-notif', { hasText: 'menu' })).toBeVisible({ timeout: 15_000 });
  await page.mouse.click(10, 10);
  await page.waitForTimeout(1500);
  await page.locator('#testo').click({ button: 'right' });
  await expect.poll(async () => {
    const s = await statoDelloStrato(app);
    return Boolean(s && s.aperto && s.visibile);
  }, { timeout: 15_000 }).toBe(true);
  expect(delMenu(await page.evaluate(() => window.entrati))).toEqual([]);
});

test('esplora: dopo «Copia» scelto nello strato, il content script non apre il microfono', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer);
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.__aperture1056v = [];
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const send = w.webContents.send.bind(w.webContents);
    w.webContents.send = (canale, msg, ...resto) => {
      if (canale === 'shell:microfono' && msg && msg.azione === 'apri') globalThis.__aperture1056v.push(msg.id);
      return send(canale, msg, ...resto);
    };
  });
  await page.locator('#testo').selectText();
  await page.locator('#testo').click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  await menu.icona('copy').click();
  await expect.poll(async () => (await statoDelloStrato(app))?.aperto).toBe(false);
  const microfono = await dalContent(app, 'globalThis.SN_MICROFONO_CORNICE.apri({}).then((m) => { try { m.chiudi(); } catch (_) {} return "aperto"; }, (e) => e.name)');
  expect(microfono).toBe('NotAllowedError');
  expect(await app.evaluate(() => globalThis.__aperture1056v)).toEqual([]);
});
