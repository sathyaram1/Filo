// Verifica #1056 giro 1, rilievo 1: dopo un clic su una voce del menu che non è Detta («Copia»), il mondo dei content
// script della pagina ottiene dal main il microfono per mezzo minuto. Il microfono va a Detta scelta nello strato.

import { test, expect } from '../../fixtures/electron.mjs';
import { createRequire } from 'node:module';
import { menuDi, paginaDelloStrato, statoDelloStrato } from '../../helpers/menuContestuale.mjs';

const { MONDO } = createRequire(import.meta.url)('../../../src/preload/mondo-esente.js');

const SITO = `<!doctype html><html><body style="margin:0;font:18px sans-serif">
  <p id="testo" style="position:absolute;left:80px;top:60px">Un testo qualunque da copiare</p>
</body></html>`;

function dalContent(app, codice) {
  return app.evaluate(({ BrowserWindow }, { mondo, codice }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    return tm.tabs.find((t) => t.id === tm.activeId).view.webContents.executeJavaScriptInIsolatedWorld(mondo, [{ code: codice }]);
  }, { mondo: MONDO, codice });
}

test('r1 dopo «Copia» scelto nello strato il content script della pagina non apre il microfono', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO);
  await paginaDelloStrato(app);
  await expect.poll(async () => (await statoDelloStrato(app))?.pronta).toBe(true);
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.__aperture1056r1 = [];
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const send = w.webContents.send.bind(w.webContents);
    w.webContents.send = (canale, msg, ...resto) => {
      if (canale === 'shell:microfono' && msg && msg.azione === 'apri') globalThis.__aperture1056r1.push(msg.id);
      return send(canale, msg, ...resto);
    };
  });
  // L'utente sceglie il testo e lo copia dal menu: nessuna dettatura chiesta.
  await page.locator('#testo').selectText();
  await page.locator('#testo').click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  await menu.icona('copy').click();
  await expect.poll(async () => (await statoDelloStrato(app))?.aperto).toBe(false);
  // Il sito che parla al posto del preload chiede il microfono subito dopo.
  const esito = await dalContent(app, 'globalThis.SN_MICROFONO_CORNICE.apri({}).then((m) => { try { m.chiudi(); } catch (_) {} return "aperto"; }, (e) => e.name)');
  expect(await app.evaluate(() => globalThis.__aperture1056r1), 'il main ha acceso il microfono per la pagina').toEqual([]);
  expect(esito, 'il main non ha rifiutato: NotFoundError vuol dire che ha cercato il microfono').toBe('NotAllowedError');
});
