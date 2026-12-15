// #586.2, #1453.1 — I riquadri aperti dal menu si vedono e si usano dove si è aperto il menu: dentro una finestra modale
// del sito e a schermo intero; Incolla in un pannello del sito che si chiude al clic fuori non lo chiude; un avviso della
// pagina non copre il menu aperto in un riquadro incorporato. Ogni caso col menu nello strato (di serie) e nella pagina.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { statoDi, scrivi, nelMondoDiFilo, clicca } from './helpers/riquadri.mjs';
import { premiNellaBarra } from './helpers/barra.mjs';

const DIALOGO = `<!doctype html><html><body style="margin:0;height:100vh;font-family:sans-serif">
  <p>Pagina sotto il dialogo</p>
  <dialog id="d" style="width:560px;height:380px"><p id="dp" style="font-size:22px">Testo dentro il dialogo del sito</p></dialog>
  <script>document.getElementById('d').showModal();</script>
</body></html>`;

const PIENO = `<!doctype html><html><body style="margin:0;font-family:sans-serif">
  <div id="stage" style="width:480px;height:320px;background:#000;color:#fff">
    <p id="sp" style="font-size:22px;margin:0;padding:40px">Il lettore del sito</p>
    <video width="320" height="120" style="background:#111"></video>
  </div>
</body></html>`;

// Il pannello che il sito chiude al primo clic fuori, come una ricerca che si apre sopra la pagina.
const PANNELLO = `<!doctype html><html><body style="margin:0;height:100vh;font-family:sans-serif">
  <div id="panel" style="position:fixed;top:40px;left:40px;width:420px;padding:24px;background:#eee">
    <input id="campo" style="width:360px;font-size:18px">
  </div>
  <script>
    window.__chiusoDa = '';
    for (const t of ['pointerdown', 'mousedown', 'click']) {
      document.addEventListener(t, (e) => {
        const p = document.getElementById('panel');
        if (!p.hidden && !p.contains(e.target)) { p.hidden = true; window.__chiusoDa = t; }
      });
    }
    document.getElementById('campo').addEventListener('focusout', (e) => {
      const p = document.getElementById('panel');
      if (!p.hidden && !(e.relatedTarget && p.contains(e.relatedTarget))) { p.hidden = true; window.__chiusoDa = 'focusout'; }
    });
  </script>
</body></html>`;

async function schermoIntero(app, page) {
  const id = await app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const tab = tm.tabs.find((t) => t.view.webContents.getURL() === u);
    tab.view.webContents.executeJavaScript('document.getElementById("stage").requestFullscreen().catch(()=>{}); true', true);
    return tab.id;
  }, page.url());
  await page.waitForFunction(() => document.fullscreenElement && document.fullscreenElement.id === 'stage', null, { timeout: 8000 });
  return id;
}

// Il riquadro del feedback a schermo e capace di ricevere quello che l'utente scrive col suo mouse e la sua tastiera.
async function feedbackUsabile(app, page) {
  await expect.poll(async () => (await statoDi(app, page, '.sn-fb-text'))?.visibile ?? false, { timeout: 8000 }).toBe(true);
  // Il riquadro si posa per qualche frame: il clic va dove sta fermo.
  await page.waitForTimeout(400);
  await scrivi(app, page, '.sn-fb-text', 'ciao filo');
  await expect.poll(async () => (await statoDi(app, page, '.sn-fb-text'))?.valore ?? '', { timeout: 4000 }).toContain('ciao filo');
}

// Il QR è dove lo vede l'utente: al centro dell'immagine il punto più in alto è il QR, non il dialogo o lo schermo intero.
async function qrInVista(app, page) {
  await expect.poll(async () => (await statoDi(app, page, '.sn-qr-card img'))?.visibile ?? false, { timeout: 8000 }).toBe(true);
  return nelMondoDiFilo(app, page, () => {
    const T = globalThis.SN_FILO_UI._test;
    const img = T.trova('.sn-qr-card img');
    const r = img.getBoundingClientRect();
    const el = T.daPunto(r.left + r.width / 2, r.top + r.height / 2);
    return !!el && (el === img || img.contains(el));
  });
}

// Dove il riquadro resta nel documento (le pagine di Filo, un sito senza lo strato dei riquadri) vale lo stesso punto
// d'aggancio: dentro la finestra modale aperta, e quando questa si chiude torna alla radice con quello che c'era scritto.
test('nel documento il feedback si apre dentro la finestra modale e, chiusa questa, resta col testo scritto', async ({ app, openTab }) => {
  const page = await openTab('filo://newtab/');
  await expect(page.locator('#input')).toBeVisible({ timeout: 10_000 });
  await page.evaluate(() => {
    const d = document.createElement('dialog');
    d.id = 'finestra';
    d.innerHTML = '<p id="dp" style="font-size:22px">Una finestra modale</p>';
    document.body.appendChild(d);
    d.showModal();
  });
  await page.locator('#dp').click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible({ timeout: 8000 });
  await menu.scegli('Invia feedback');
  await feedbackUsabile(app, page);
  expect(await page.evaluate(() => !!document.querySelector('#finestra .sn-fb-text')), 'il riquadro non sta nella finestra modale').toBe(true);
  await page.evaluate(() => document.getElementById('finestra').close());
  await expect.poll(() => page.evaluate(() => {
    const t = document.querySelector('.sn-fb-text');
    return !!t && !document.getElementById('finestra').contains(t) && t.getClientRects().length > 0 ? t.value : null;
  }), { timeout: 4000 }).toContain('ciao filo');
});

// Il menu sta solo nello strato (#1056): quello nella pagina non c'è più.
for (const [modo, strato] of [['menu nello strato', null]]) {
  test.describe(modo, () => {

    test('dialogo modale: «Invia feedback» apre un riquadro che si usa', async ({ app, openTab, testServer }) => {
      const page = await testServer.openReady(openTab, DIALOGO);
      await page.locator('#dp').click({ button: 'right' });
      const menu = menuDi(page);
      await expect(menu.principale).toBeVisible({ timeout: 8000 });
      await menu.scegli('Invia feedback');
      await feedbackUsabile(app, page);
    });

    test('dialogo modale: il QR della pagina si apre davanti al dialogo e si chiude', async ({ app, openTab, testServer }) => {
      const page = await testServer.openReady(openTab, DIALOGO);
      await premiNellaBarra(app, 'qrCode');
      expect(await qrInVista(app, page), 'il QR sta dietro il dialogo del sito').toBe(true);
      if (strato === null) await page.screenshot({ path: 'tests/.shots/qr-sopra-il-dialogo.png' }).catch(() => {});
      // Si usa: «Copia link» risponde al clic vero, e il clic fuori dalla carta lo chiude.
      const copia = await statoDi(app, page, '.sn-qr-card button:last-child');
      expect(copia && copia.visibile).toBe(true);
      await page.mouse.click(10, 10);
      await expect.poll(async () => statoDi(app, page, '.sn-qr-overlay'), { timeout: 4000 }).toBeNull();
    });

    test('schermo intero: «Invia feedback» apre un riquadro visibile che si usa', async ({ app, openTab, testServer }) => {
      const page = await testServer.openReady(openTab, PIENO);
      await schermoIntero(app, page);
      await page.locator('#sp').click({ button: 'right' });
      const menu = menuDi(page);
      await expect(menu.principale).toBeVisible({ timeout: 8000 });
      await menu.scegli('Invia feedback');
      await feedbackUsabile(app, page);
    });

    test('schermo intero: il QR della pagina si vede sopra il lettore', async ({ app, openTab, testServer }) => {
      const page = await testServer.openReady(openTab, PIENO);
      await schermoIntero(app, page);
      await premiNellaBarra(app, 'qrCode');
      expect(await qrInVista(app, page), 'il QR sta sotto l’elemento a schermo intero').toBe(true);
    });

    test('pannello che si chiude al clic fuori: Incolla scrive nel campo e il pannello resta aperto', async ({ app, openTab, testServer }) => {
      const page = await testServer.openReady(openTab, PANNELLO);
      await app.evaluate(({ clipboard }) => clipboard.writeText('testo incollato'));
      await page.locator('#campo').click();
      await page.locator('#campo').click({ button: 'right' });
      const menu = menuDi(page);
      await expect(menu.principale).toBeVisible({ timeout: 8000 });
      await menu.scegli('Incolla');
      await expect(page.locator('#campo')).toHaveValue('testo incollato', { timeout: 4000 });
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => window.__chiusoDa), 'il clic sul menu è arrivato al sito come clic fuori').toBe('');
      await expect(page.locator('#panel')).toBeVisible();
    });

    test('#1453.1 un avviso della pagina non copre il menu aperto in un riquadro incorporato in basso a destra', async ({ app, openTab, testServer }) => {
      const dentro = testServer.html(`<!doctype html><html><body style="margin:0;height:100vh;background:#f4f0e8">
        <a id="l" href="${testServer.origin}/una-pagina" style="position:absolute;right:6px;bottom:4px;font-size:16px">un collegamento</a>
      </body></html>`);
      const page = await testServer.openReady(openTab, `<!doctype html><html><body style="margin:0;height:100vh">
        <iframe id="f" src="${dentro}" style="position:fixed;right:0;bottom:0;width:560px;height:420px;border:0"></iframe>
      </body></html>`);
      const frame = page.frames().find((f) => f.url() === dentro) || await (await page.locator('#f').elementHandle()).contentFrame();
      await frame.waitForSelector('#l');
      // Durata 0: resta finché non lo si chiude, e intanto ogni menu in quell'angolo ne sarebbe coperto.
      await nelMondoDiFilo(app, page, () => {
        globalThis.SN_POPUP.showToast('Copiato negli appunti: https://example.com/una-pagina-con-un-indirizzo-abbastanza-lungo', { duration: 0 });
      });
      await expect.poll(async () => (await statoDi(app, page, '.sn-toast'))?.visibile ?? false, { timeout: 4000 }).toBe(true);
      await frame.locator('#l').click({ button: 'right' });
      const menu = menuDi(frame);
      await expect(menu.principale).toBeVisible({ timeout: 8000 });
      await page.waitForTimeout(400);
      if (menu.superficie === frame) {
        // Il menu nel documento del riquadro: al centro di ogni sua voce, nella pagina principale, non c'è l'avviso.
        const f = await page.locator('#f').boundingBox();
        const centri = await menu.locator('.sn-menu button').evaluateAll((bs) => bs.filter((b) => b.getClientRects().length)
          .map((b) => { const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }));
        expect(centri.length).toBeGreaterThan(3);
        const coperte = await nelMondoDiFilo(app, page, (pts) => pts.filter((p) => {
          const el = globalThis.SN_FILO_UI._test.daPunto(p.x, p.y);
          return !!(el && el.closest && el.closest('.sn-toasts'));
        }).length, centri.map((c) => ({ x: f.x + c.x, y: f.y + c.y })));
        expect(coperte, 'l’avviso della pagina copre delle voci del menu').toBe(0);
      }
      await menu.scegli('Invia feedback');
      await expect.poll(async () => (await statoDi(app, page, '.sn-fb-text', frame))?.visibile
        || (await statoDi(app, page, '.sn-fb-text'))?.visibile || false, { timeout: 8000 }).toBe(true);
      // Chiuso il menu, l'avviso torna: il clic sulla voce non l'ha chiuso.
      await expect.poll(async () => (await statoDi(app, page, '.sn-toast'))?.visibile ?? false, { timeout: 4000 }).toBe(true);
      void clicca;
    });
  });
}
