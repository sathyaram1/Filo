// Esplorazione del giro 1 di #1715.1: F11 sulle pagine di Filo e coi sottomenu, Esc a finestra normale su una pagina
// riscritta col menu aperto, e la prova della fila durante l'entrata messa contro la misura vecchia.

import { test, expect } from '../../fixtures/electron.mjs';
import { premi } from '../../helpers/barra.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const stato = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const tm = w._filoTabs;
  const t = tm.tabs.find((x) => x.id === tm.activeId);
  return { schermoIntero: !!tm.contentFullscreen, visibili: tm.schedeInAlto.visibili, alto: t.view.getBounds().y };
});
const schermoIntero = (app, on) => app.evaluate(({ BrowserWindow }, v) => {
  BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.setContentFullscreen(v);
}, on);
const menuVisibili = (scheda) => menuDi(scheda).locator('.sn-menu:visible').count();

test('esplora: F11 col menu del tasto destro aperto su una pagina di Filo', async ({ app, openTab }) => {
  const page = await openTab('filo://options/');
  await page.waitForLoadState('domcontentloaded');
  await pausa(1500);
  const bersaglio = page.locator('h1, h2, h3, label, p').first();
  await bersaglio.click({ button: 'right' });
  await expect.poll(() => menuVisibili(page), { timeout: 8000 }).toBeGreaterThan(0);
  await premi(app, 'scheda', 'F11');
  await expect.poll(async () => (await stato(app)).schermoIntero, { timeout: 8000 }).toBe(true);
  await expect.poll(() => menuVisibili(page), { timeout: 3000, message: 'entrando il menu della pagina di Filo si chiude' }).toBe(0);
  await pausa(700);
  await bersaglio.click({ button: 'right' });
  await expect.poll(() => menuVisibili(page), { timeout: 8000 }).toBeGreaterThan(0);
  await premi(app, 'scheda', 'F11');
  await expect.poll(async () => (await stato(app)).schermoIntero, { timeout: 8000 }).toBe(false);
  await expect.poll(() => menuVisibili(page), { timeout: 3000, message: 'uscendo il menu della pagina di Filo si chiude' }).toBe(0);
});

test('esplora: F11 col sottomenu di una voce aperto chiude tutto', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><body style="margin:0;padding:40px;height:1400px;font:16px sans-serif"><p id="t" style="margin-top:300px">parola dentro una frase</p></body>');
  await page.locator('#t').selectText();
  await page.locator('#t').click({ button: 'right' });
  const m = menuDi(page);
  await expect(m.locator('.sn-menu').first()).toBeVisible({ timeout: 8000 });
  const conVarianti = m.locator('.sn-menu:not(.sn-menu-sub) [data-sn-varianti="1"]').first();
  if (await conVarianti.count()) {
    await conVarianti.hover();
    await conVarianti.click({ button: 'right' }).catch(() => {});
    await pausa(600);
  }
  const prima = await menuVisibili(page);
  console.log('menu visibili prima di F11:', prima, 'sotto:', await m.locator('.sn-menu-sub:visible').count());
  await premi(app, 'scheda', 'F11');
  await expect.poll(async () => (await stato(app)).schermoIntero, { timeout: 8000 }).toBe(true);
  await expect.poll(() => menuVisibili(page), { timeout: 3000 }).toBe(0);
  await schermoIntero(app, false);
});

const riscrittaCheFerma = () => `<!doctype html><html><body><p>prima</p><script>
  setTimeout(function () {
    document.open();
    document.write(${JSON.stringify('<!doctype html><html><head><script>window.addEventListener("keydown",function(e){if(e.key==="Escape"){e.preventDefault();e.stopImmediatePropagation();}},true);<\/script></head><body style="margin:0;height:1200px;font:16px sans-serif"><p id="t" style="margin:60px">parola dentro una frase</p></body></html>').replace(/<\//g, '<\\/')});
    document.close();
  }, 300);
</script></body></html>`;

test('esplora: pagina riscritta che ferma l\'Esc, finestra normale, menu aperto: l\'Esc lo chiude?', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, riscrittaCheFerma());
  await expect(page.locator('#t')).toHaveText('parola dentro una frase', { timeout: 8000 });
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
  await pausa(400);
  await page.locator('#t').click({ button: 'right' });
  await expect.poll(() => menuVisibili(page), { timeout: 8000 }).toBeGreaterThan(0);
  await pausa(300);
  await premi(app, 'scheda', 'Escape');
  await pausa(1000);
  console.log('menu visibili dopo Esc a finestra normale su pagina riscritta:', await menuVisibili(page));
});

// La prova della fila del ramo, con la cima tenuta dalla prima misura come faceva il codice di prima: deve diventare rossa.
test('esplora: entrata a schermo intero, prima riga di un riquadro a metà, con la cima tenuta (mutante)', async ({ app, openTab, testServer }) => {
  const dentro = testServer.html('<!doctype html><html><body style="margin:0;background:#cde;height:100vh">Video</body></html>', { pubblico: true });
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="margin:0">
    <div style="height:200px">Articolo</div>
    <iframe id="meta" src="${dentro}" style="display:block;width:600px;height:250px;border:0;margin-left:100px"></iframe>
    <div style="height:900px"></div></body></html>`);
  await expect.poll(() => page.frames().length).toBeGreaterThan(1);
  await app.evaluate(({ BrowserWindow }) => {
    const s = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.schedeInAlto;
    const vera = s._cimaSulloSchermo.bind(s);
    let tenuta = null;
    globalThis.__cimeMisurate = 0;
    s._cimaSulloSchermo = (v) => { globalThis.__cimeMisurate += 1; if (tenuta === null) tenuta = vera(v); return tenuta; };
  });
  const prima = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const b = w.getBounds();
    w.setBounds({ x: b.x, y: 320, width: b.width, height: b.height });
    globalThis.__veroSchermoIntero = w.setFullScreen;
    w.setFullScreen = () => {};
    return b;
  });
  try {
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito).getContentBounds().y)).toBeGreaterThan(250);
    await pausa(300);
    await schermoIntero(app, true);
    await expect.poll(async () => (await stato(app)).alto).toBe(0);
    const meta = await page.locator('#meta').boundingBox();
    const x = Math.round(meta.x + 200);
    const y = Math.round(meta.y + 1);
    await page.mouse.move(x, y);
    await page.mouse.move(x + 1, y);
    await pausa(400);
    await app.evaluate(({ BrowserWindow }, b) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
      w.setBounds({ x: b.x, y: 0, width: b.width, height: b.height });
    }, prima);
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito).getContentBounds().y)).toBeLessThan(5);
    await pausa(300);
    for (let i = 0; i < 4; i += 1) { await page.mouse.move(x + (i % 2), y); await pausa(80); }
    await pausa(1000);
    console.log('mutante: misure', await app.evaluate(() => globalThis.__cimeMisurate), 'schede visibili', (await stato(app)).visibili);
  } finally {
    await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
      if (globalThis.__veroSchermoIntero) w.setFullScreen = globalThis.__veroSchermoIntero;
    });
  }
});
