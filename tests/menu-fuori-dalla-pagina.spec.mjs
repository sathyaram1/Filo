// #1056 — il sito non ha più niente del menu del tasto destro da leggere o premere: nel suo documento non entra niente
// del menu, nemmeno quando lo strato non risponde, e il content script non ottiene dal main appunti, cronologia o
// microfono senza un clic sullo strato. Regole: patterns/un-pezzo-di-filo-in-un-sito-ubbidisce-solo-all-utente.md

import { test, expect } from './fixtures/electron.mjs';
import { createRequire } from 'node:module';
import { menuDi, paginaDelloStrato, statoDelloStrato } from './helpers/menuContestuale.mjs';

const { MONDO } = createRequire(import.meta.url)('../src/preload/mondo-esente.js');
const SEGRETO = 'password-copiata-1056';

// Lo script del sito osserva il suo documento dal primo istante: ogni elemento che vi entra, anche dentro i nodi che
// arrivano dopo, finisce in `window.entrati` con la sua classe e i suoi attributi.
const SITO = `<!doctype html><html><head><script>
  window.entrati = [];
  const descrivi = (el) => el.tagName + ' ' + [...el.attributes].map((a) => a.name + '=' + a.value).join(' ');
  new MutationObserver((lista) => {
    for (const m of lista) for (const n of m.addedNodes) {
      if (n.nodeType !== 1) continue;
      window.entrati.push(descrivi(n));
      for (const d of n.querySelectorAll('*')) window.entrati.push(descrivi(d));
    }
  }).observe(document, { childList: true, subtree: true });
</script></head><body style="margin:0;font:18px sans-serif">
  <p id="testo" style="position:absolute;left:80px;top:80px">Un testo qualunque da scegliere</p>
</body></html>`;

// Il mondo dei content script della scheda davanti, dove un sito che ne rompe il confine parlerebbe col main.
function dalContent(app, codice) {
  return app.evaluate(({ BrowserWindow }, { mondo, codice }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    return tm.tabs.find((t) => t.id === tm.activeId).view.webContents.executeJavaScriptInIsolatedWorld(mondo, [{ code: codice }]);
  }, { mondo: MONDO, codice });
}

const delMenu = (entrati) => entrati.filter((e) => /sn-menu|data-sn-ui/.test(e));

async function apri(app, openTab, testServer) {
  const page = await testServer.openReady(openTab, SITO);
  await paginaDelloStrato(app);
  await expect.poll(async () => (await statoDelloStrato(app))?.pronta).toBe(true);
  await page.evaluate(() => { window.entrati = []; });
  return page;
}

test('dopo un tasto destro lo script del sito non trova niente del menu nel suo documento', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer);
  await page.locator('#testo').selectText();
  await page.locator('#testo').click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  // L'utente lo usa: apre il «+» e ci passa sopra.
  await menu.piu.click();
  await menu.primaVoce.hover();
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await statoDelloStrato(app))?.aperto).toBe(false);
  expect(delMenu(await page.evaluate(() => window.entrati))).toEqual([]);
  expect(await page.evaluate(() => document.querySelectorAll('.sn-menu, [class*="sn-menu"]').length)).toBe(0); // menu-dal-sito
});

test('lo strato che non risponde non lascia il menu nella pagina: niente entra nel documento, e l\'utente lo sa', async ({ app, avvisi, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await apri(app, openTab, testServer);
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.strato.disegnato = () => {};
  });
  await page.locator('#testo').click({ button: 'right' });
  await expect((await avvisi()).locator('.shell-notif', { hasText: 'Il menu del tasto destro non si è aperto' })).toBeVisible({ timeout: 8000 });
  await page.waitForTimeout(500);
  expect(delMenu(await page.evaluate(() => window.entrati))).toEqual([]);
  expect(await dalContent(app, 'globalThis.SN_MENU.isOpen()')).toBe(false);
});

test('il content script non ottiene dal main appunti, cronologia o microfono senza un clic sullo strato', async ({ app, shell, openTab, testServer }) => {
  await app.evaluate(({ clipboard }, s) => clipboard.writeText(s), SEGRETO);
  await shell.evaluate((s) => window.filoShell.message({ type: 'push_clipboard_entry', entry: { type: 'text', text: s } }), SEGRETO);
  const page = await apri(app, openTab, testServer);
  // L'utente clicca la pagina e apre il menu lì, poi lo chiude: il sito ha il clic e il tasto destro veri.
  await page.locator('#testo').click();
  await page.locator('#testo').click({ button: 'right' });
  await expect(menuDi(page).principale).toBeVisible();
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await statoDelloStrato(app))?.aperto).toBe(false);

  const appunti = await dalContent(app, 'chrome.runtime.sendMessage({ type: "appunti_di_filo" })');
  expect(appunti).toMatchObject({ ok: false, code: 'forbidden' });
  const cronologia = await dalContent(app, 'chrome.runtime.sendMessage({ type: "get_clipboard_history" })');
  expect(cronologia).toMatchObject({ ok: false, code: 'forbidden' });
  expect(JSON.stringify([appunti, cronologia])).not.toContain(SEGRETO);
  // Il microfono: la cornice non riceve l'ordine di aprirlo.
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.__aperture1056 = [];
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const send = w.webContents.send.bind(w.webContents);
    w.webContents.send = (canale, msg, ...resto) => {
      if (canale === 'shell:microfono' && msg && msg.azione === 'apri') globalThis.__aperture1056.push(msg.id);
      return send(canale, msg, ...resto);
    };
  });
  const microfono = await dalContent(app, 'globalThis.SN_MICROFONO_CORNICE.apri({}).then(() => "aperto", (e) => e.name)');
  expect(microfono).toBe('NotAllowedError');
  expect(await app.evaluate(() => globalThis.__aperture1056)).toEqual([]);
});
