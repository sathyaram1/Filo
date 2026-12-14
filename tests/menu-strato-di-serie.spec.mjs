// #1055, #1056 — il tasto destro apre il menu solo nello strato sopra la scheda: un riquadro piccolo non lo taglia, un
// clic fuori non arriva alla pagina, uno strato che non risponde si ricrea e l'utente lo sa, senza menu nella pagina;
// sulle pagine di Filo anche, e lì un menu proprio della pagina vince (#1055.1). Regole:
// patterns/il-menu-del-tasto-destro-sta-in-uno-strato-sopra-la-scheda.md

import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test, expect } from './fixtures/electron.mjs';
import { menuDi, paginaDelloStrato, statoDelloStrato } from './helpers/menuContestuale.mjs';

const { MONDO } = createRequire(import.meta.url)('../src/preload/mondo-esente.js');
const SHOTS = 'tests/.shots/1055';
mkdirSync(SHOTS, { recursive: true });

// La pagina tiene i mousedown e i clic che riceve, e un riquadro piccolo di un altro sito.
const REGISTRA = `<script>
  window.visti = [];
  for (const t of ['mousedown', 'click']) addEventListener(t, (e) => visti.push({ t, tasto: e.button, id: e.target.id }), true);
</script>`;

async function sitoColRiquadro(openTab, testServer) {
  const dentro = testServer.html(`<!doctype html><html><body style="margin:0;font:13px sans-serif">
    <p id="interno" style="margin:6px">riquadro piccolo</p>${REGISTRA}</body></html>`).replace('127.0.0.1', 'localhost');
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="margin:0;font:16px sans-serif">
    <p id="testo" style="position:absolute;left:400px;top:40px">testo da copiare</p>
    <iframe id="riquadro" src="${dentro}" style="position:absolute;left:40px;top:40px;width:160px;height:44px;border:1px solid #999"></iframe>
    ${REGISTRA}</body></html>`);
  await expect.poll(() => page.frames().length).toBe(2);
  const riquadro = page.frames().find((f) => f !== page.mainFrame());
  await expect(riquadro.locator('#interno')).toBeVisible();
  return { page, riquadro };
}

async function strato(app) {
  const s = await paginaDelloStrato(app);
  await expect.poll(async () => (await statoDelloStrato(app))?.pronta).toBe(true);
  return s;
}

// Nel mondo dei content script della scheda davanti: lì il menu nella pagina c'era, e lì non deve tornare.
function nelContent(app, codice) {
  return app.evaluate(({ BrowserWindow }, { mondo, codice }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    return tm.tabs.find((t) => t.id === tm.activeId).view.webContents.executeJavaScriptInIsolatedWorld(mondo, [{ code: codice }]);
  }, { mondo: MONDO, codice });
}

// menu-dal-sito: la prova cerca il menu nel documento della scheda, dove non deve esserci.
const MENU_NELLA_PAGINA = `(() => {
  const el = globalThis.SN_FILO_UI && globalThis.SN_FILO_UI._test.trova('.sn-menu');
  if (!el) return null;
  const b = el.getBoundingClientRect();
  return b.width > 0 && b.height > 0 ? { x: b.x, y: b.y, w: b.width, h: b.height } : null;
})()`;

// Quello che vede l'utente: la scheda con sopra lo strato, sovrapposti (le due viste si catturano una per volta).
async function scattaFinestra(app, page, nome) {
  const [sotto, sopra] = await app.evaluate(async ({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
    const scheda = tm.tabs.find((t) => t.id === tm.activeId).view.webContents;
    return Promise.all([scheda, tm.strato.vista.webContents].map(async (wc) => (await wc.capturePage()).toPNG().toString('base64')));
  });
  const insieme = await page.evaluate(async ([a, b]) => {
    const img = (s) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = `data:image/png;base64,${s}`; });
    const [ia, ib] = [await img(a), await img(b)];
    const c = document.createElement('canvas');
    c.width = ia.width; c.height = ia.height;
    const g = c.getContext('2d');
    g.drawImage(ia, 0, 0);
    g.drawImage(ib, 0, 0, ia.width, ia.height);
    return c.toDataURL('image/png').split(',')[1];
  }, [sotto, sopra]);
  writeFileSync(`${SHOTS}/${nome}.png`, Buffer.from(insieme, 'base64'));
}

const mediana = (v) => { const s = [...v].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

test('di serie: nel riquadro piccolo il menu si vede intero, sopra la pagina, e un clic fuori lo chiude senza arrivare al sito', async ({ app, openTab, testServer }) => {
  const { page, riquadro } = await sitoColRiquadro(openTab, testServer);
  const vista = await strato(app);
  const b = await page.locator('#riquadro').boundingBox();
  await page.mouse.click(b.x + 60, b.y + 20, { button: 'right' });
  await expect.poll(async () => (await statoDelloStrato(app))?.aperto).toBe(true);
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  await expect(menu.voce('Chiedi a Filo')).toBeVisible();
  // Più grande del riquadro e tutto dentro lo strato, che è grande quanto la scheda: niente di tagliato.
  const m = await menu.principale.boundingBox();
  expect(m.width > b.width || m.height > b.height, `menu ${m.width}x${m.height}, riquadro ${b.width}x${b.height}`).toBe(true);
  const area = await vista.evaluate(() => ({ w: innerWidth, h: innerHeight }));
  expect(m.x >= 0 && m.y >= 0 && m.x + m.width <= area.w && m.y + m.height <= area.h).toBe(true);
  // menu-dal-sito: nel documento del riquadro e della pagina non c'è niente del menu.
  expect(await riquadro.evaluate(() => document.querySelectorAll('.sn-menu').length)).toBe(0);
  expect(await page.evaluate(() => document.querySelectorAll('.sn-menu').length)).toBe(0); // menu-dal-sito
  await scattaFinestra(app, page, 'riquadro-piccolo');

  // Il clic fuori cade sullo strato: chiude, e al sito sotto non arriva niente.
  await page.evaluate(() => { window.visti = []; });
  await riquadro.evaluate(() => { window.visti = []; });
  const t = await page.locator('#testo').boundingBox();
  await vista.mouse.click(t.x + 10, t.y + 8);
  await expect.poll(async () => { const s = await statoDelloStrato(app); return !!s && !s.aperto && !s.visibile; }).toBe(true);
  expect(await page.evaluate(() => window.visti)).toEqual([]);
  expect(await riquadro.evaluate(() => window.visti)).toEqual([]);
});

test('Shift+F10 apre il menu nello strato come il tasto destro', async ({ app, openTab, testServer }) => {
  const { page } = await sitoColRiquadro(openTab, testServer);
  await strato(app);
  await page.locator('#testo').click();
  await page.keyboard.press('Shift+F10');
  await expect.poll(async () => (await statoDelloStrato(app))?.aperto).toBe(true);
  await expect(menuDi(page).principale).toBeVisible();
});

// #1056 — il menu nella pagina non c'è più, nemmeno come riserva: lo strato guasto si ricrea, l'errore va nel registro
// del main e la cornice dice all'utente che può riprovare.
test.describe('lo strato che non risponde', () => {
  async function seguiErrori(app) {
    await app.evaluate(() => {
      globalThis.__erroriStrato = [];
      const prima = console.error;
      console.error = (...a) => { globalThis.__erroriStrato.push(a.map(String).join(' ')); return prima.apply(console, a); };
    });
  }
  const erroriStrato = (app) => app.evaluate(() => globalThis.__erroriStrato.filter((e) => e.includes('strato del menu')));
  const AVVISO = 'Il menu del tasto destro non si è aperto';

  test('non disegna: niente menu nella pagina, la vista rinasce, l\'utente lo sa, e il tasto destro dopo funziona', async ({ app, avvisi, openTab, testServer }) => {
    test.setTimeout(60_000);
    const { page } = await sitoColRiquadro(openTab, testServer);
    await strato(app);
    await seguiErrori(app);
    const primaVista = (await statoDelloStrato(app)).vista;
    // Lo strato muto: riceve il menu e non dice mai di averlo disegnato.
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.strato.disegnato = () => {};
    });
    const t = await page.locator('#testo').boundingBox();
    await page.mouse.click(t.x + 20, t.y + 8, { button: 'right' });
    const vistaAvvisi = await avvisi();
    await expect(vistaAvvisi.locator('.shell-notif', { hasText: AVVISO })).toBeVisible({ timeout: 8000 });
    await vistaAvvisi.screenshot({ path: `${SHOTS}/strato-guasto.png` });
    expect((await erroriStrato(app)).join('\n')).toContain('non ha disegnato il menu');
    expect(await nelContent(app, MENU_NELLA_PAGINA)).toBeNull();
    expect(await nelContent(app, 'globalThis.SN_MENU.isOpen()')).toBe(false);
    await expect.poll(async () => { const s = await statoDelloStrato(app); return !!s && s.pronta && s.vista !== null && s.vista !== primaVista; }).toBe(true);

    // La vista nuova disegna: il tasto destro di nuovo apre il menu nello strato.
    await app.evaluate(({ BrowserWindow }) => { delete BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.strato.disegnato; });
    await page.mouse.click(t.x + 20, t.y + 8, { button: 'right' });
    await expect.poll(async () => (await statoDelloStrato(app))?.aperto).toBe(true);
    await expect(menuDi(page).principale).toBeVisible();
    expect(await nelContent(app, MENU_NELLA_PAGINA)).toBeNull();
  });

  test('non finisce di caricare: niente menu nella pagina e l\'avviso arriva', async ({ app, avvisi, openTab, testServer }) => {
    const { page } = await sitoColRiquadro(openTab, testServer);
    await strato(app);
    await seguiErrori(app);
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.strato._pronta = async () => false;
    });
    const t = await page.locator('#testo').boundingBox();
    await page.mouse.click(t.x + 20, t.y + 8, { button: 'right' });
    await expect((await avvisi()).locator('.shell-notif', { hasText: AVVISO })).toBeVisible({ timeout: 8000 });
    expect((await erroriStrato(app)).join('\n')).toContain('non ha finito di caricare');
    await page.waitForTimeout(500);
    expect(await nelContent(app, MENU_NELLA_PAGINA)).toBeNull();
    expect(await nelContent(app, 'globalThis.SN_MENU.isOpen()')).toBe(false);
  });

  test('un tasto destro che il main non ha visto non apre niente e non fa comparire l\'avviso', async ({ app, openTab, testServer }) => {
    const { page } = await sitoColRiquadro(openTab, testServer);
    await strato(app);
    const guasti = await avvisiDelGuasto(app);
    // Un tasto destro fabbricato: il preload lo ignora, e il content script chiamato a mano non ha il riquadro visto.
    await nelContent(app, 'globalThis.SN_MENU.open({ x: 10, y: 10, items: [{ type: "item", label: "finta", onClick() {} }] }), true');
    await page.waitForTimeout(1800);
    expect((await statoDelloStrato(app)).aperto).toBe(false);
    expect(await nelContent(app, MENU_NELLA_PAGINA)).toBeNull();
    expect(await nelContent(app, 'globalThis.SN_MENU.isOpen()')).toBe(false);
    expect(await guasti()).toEqual([]);
  });
});

// Gli avvisi di strato guasto che la cornice riceve.
async function avvisiDelGuasto(app) {
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.__guasti1056 = [];
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const send = w.webContents.send.bind(w.webContents);
    w.webContents.send = (canale, d, ...resto) => {
      if (canale === 'shell:toast' && d && d.opts && d.opts.key === 'strato-menu-guasto') globalThis.__guasti1056.push(d.text);
      return send(canale, d, ...resto);
    };
  });
  return () => app.evaluate(() => globalThis.__guasti1056.slice());
}

// menu-dal-sito: il menu nel documento di una pagina di Filo, dove il mondo dei content script è la pagina stessa.
const MENU_NEL_DOCUMENTO = `(() => {
  const el = globalThis.SN_FILO_UI && globalThis.SN_FILO_UI._test.trova('.sn-menu');
  if (!el) return null;
  const b = el.getBoundingClientRect();
  return b.width > 0 && b.height > 0 ? { x: b.x, y: b.y, w: b.width, h: b.height } : null;
})()`;

test.describe('pagine di Filo', () => {
  // #1055.1 — anche sulle pagine di Filo il menu sta nello strato; solo un menu che la pagina disegna da sé resta suo.
  test('il tasto destro e Maiusc+F10 aprono il menu di Filo nello strato, e il punto è quello del clic', async ({ app, openTab }) => {
    const pref = await openTab('filo://preferences/preferences.html');
    await expect(pref.locator('#menuRigheSelezione')).toHaveValue('2', { timeout: 15_000 });
    const vista = await strato(app);
    await pref.locator('#sec-menu-icone h2').scrollIntoViewIfNeeded();
    const h2 = await pref.locator('#sec-menu-icone h2').boundingBox();
    await pref.mouse.click(h2.x + 10, h2.y + h2.height / 2, { button: 'right' });
    await expect.poll(async () => (await statoDelloStrato(app))?.aperto).toBe(true);
    const menu = menuDi(pref);
    await expect(menu.principale).toBeVisible();
    await expect(menu.voce('Chiedi a Filo')).toBeVisible();
    // Il menu sta dove si è cliccato: il suo angolo vicino al punto, nei px della scheda.
    const m = await menu.principale.boundingBox();
    expect(Math.abs(m.x - (h2.x + 10)) < 40 || Math.abs(m.x + m.width - (h2.x + 10)) < 40, `menu a x ${m.x}, clic a ${h2.x + 10}`).toBe(true);
    expect(await pref.evaluate(MENU_NEL_DOCUMENTO)).toBeNull();
    await scattaFinestra(app, pref, 'pagina-di-filo');
    await pref.keyboard.press('Escape');
    await expect.poll(async () => (await statoDelloStrato(app))?.aperto).toBe(false);
    expect(await pref.evaluate(() => globalThis.SN_MENU.isOpen())).toBe(false);

    // Da tastiera: Maiusc+F10 sul campo col fuoco.
    await pref.locator('#menuRigheSelezione').focus();
    await pref.keyboard.press('Shift+F10');
    await expect.poll(async () => (await statoDelloStrato(app))?.aperto).toBe(true);
    await expect(menuDi(pref).principale).toBeVisible();
    expect(await pref.evaluate(MENU_NEL_DOCUMENTO)).toBeNull();
    // Da tastiera il fuoco parte da una voce del menu (#1295), e Esc lo riporta dov'era.
    await expect.poll(() => vista.evaluate(() => !!document.activeElement?.closest?.('.sn-menu'))).toBe(true);
    await vista.keyboard.press('Escape');
    await expect.poll(async () => (await statoDelloStrato(app))?.aperto).toBe(false);
    expect(await pref.evaluate(() => document.activeElement?.id)).toBe('menuRigheSelezione');
  });

  test('dove la pagina disegna un menu suo vince il suo; i menu a icone della pagina, dal tasto destro o da un clic, stanno nello strato', async ({ app, openTab }) => {
    const pref = await openTab('filo://preferences/preferences.html');
    await expect(pref.locator('#menuRigheSelezione')).toHaveValue('2', { timeout: 15_000 });
    await strato(app);
    await pref.locator('#sec-menu-icone h2').scrollIntoViewIfNeeded();
    const h2 = await pref.locator('#sec-menu-icone h2').boundingBox();

    // Un elemento col menu suo (patterns/menu-contestuale-proprio-nelle-pagine-filo-preventdefault.md).
    await pref.evaluate(() => {
      const el = document.querySelector('#sec-menu-icone h2');
      window.__menuSuo = 0;
      el.addEventListener('contextmenu', (e) => { e.preventDefault(); window.__menuSuo += 1; });
    });
    await pref.mouse.click(h2.x + 10, h2.y + h2.height / 2, { button: 'right' });
    await expect.poll(() => pref.evaluate(() => window.__menuSuo)).toBe(1);
    await pref.waitForTimeout(1800);
    expect((await statoDelloStrato(app)).aperto).toBe(false);
    expect(await pref.evaluate(() => globalThis.SN_MENU.isOpen())).toBe(false);

    // Il menu a icone di un elemento della pagina (come le carte della home, col preventDefault che il browser non gira
    // al main): sta nello strato, e la sua voce torna alla pagina.
    await pref.evaluate(() => {
      const el = document.querySelector('#sec-menu-icone h2');
      window.__sceltaDelDestro = 0;
      el.addEventListener('contextmenu', (e) => {
        globalThis.SN_MENU.open({ x: e.clientX, y: e.clientY, items: [{ type: 'item', label: 'Voce del tasto destro', onClick: () => { window.__sceltaDelDestro += 1; } }] });
      });
    });
    await pref.mouse.click(h2.x + 10, h2.y + h2.height / 2, { button: 'right' });
    await expect.poll(async () => (await statoDelloStrato(app))?.aperto).toBe(true);
    await menuDi(pref).voce('Voce del tasto destro').click();
    await expect.poll(() => pref.evaluate(() => window.__sceltaDelDestro)).toBe(1);
    expect(await pref.evaluate(MENU_NEL_DOCUMENTO)).toBeNull();
    await expect.poll(async () => (await statoDelloStrato(app))?.aperto).toBe(false);

    // Un menu della pagina aperto da un clic (come «Altro» sulle righe di Wi-Fi e Bluetooth): nello strato anche lui,
    // subito e al punto del clic, senza aspettare un tasto destro che non c'è.
    await pref.evaluate(() => {
      const el = document.querySelector('#sec-menu-icone h2');
      window.__sceltaDellaPagina = 0;
      el.addEventListener('click', (e) => {
        globalThis.SN_MENU.open({ x: e.clientX, y: e.clientY, items: [{ type: 'item', label: 'Voce della pagina', onClick: () => { window.__sceltaDellaPagina += 1; } }] });
      });
    });
    const prima = Date.now();
    await pref.mouse.click(h2.x + 30, h2.y + h2.height / 2);
    await expect(menuDi(pref).voce('Voce della pagina')).toBeVisible();
    const dopo = Date.now() - prima;
    expect(dopo, `il menu della pagina è comparso dopo ${dopo} ms`).toBeLessThan(800);
    expect((await statoDelloStrato(app)).aperto).toBe(true);
    expect(await pref.evaluate(MENU_NEL_DOCUMENTO)).toBeNull();
    const m = await menuDi(pref).principale.boundingBox();
    const x = h2.x + 30;
    expect(Math.abs(m.x - x) < 40 || Math.abs(m.x + m.width - x) < 40, `menu a x ${m.x}, clic a ${x}`).toBe(true);
    await menuDi(pref).voce('Voce della pagina').click();
    await expect.poll(() => pref.evaluate(() => window.__sceltaDellaPagina)).toBe(1);
  });
});

// L'utente chiude il menu fra il tasto destro e il disegno (lo strato che finisce di caricare, appena aperto Filo): il
// menu non ricompare nel documento, e non è un guasto.
test.describe('chiuso prima di comparire', () => {
  async function apriLento(app, page) {
    await app.evaluate(({ BrowserWindow }) => {
      const s = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.strato;
      s._pronta = () => new Promise((ok) => setTimeout(() => ok(true), 800));
    });
    const t = await page.locator('#testo').boundingBox();
    await page.mouse.click(t.x + 20, t.y + 8, { button: 'right' });
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
      const m = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.strato.menu;
      return !!m && !m.pronto;
    })).toBe(true);
  }
  const attiva = (app, url) => app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.activate(tm.tabs.find((x) => x.view.webContents.getURL() === u).id);
  }, url);

  test('con Esc', async ({ app, openTab, testServer }) => {
    const { page } = await sitoColRiquadro(openTab, testServer);
    await strato(app);
    const guasti = await avvisiDelGuasto(app);
    await apriLento(app, page);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(2500);
    expect((await statoDelloStrato(app)).aperto).toBe(false);
    expect(await nelContent(app, MENU_NELLA_PAGINA)).toBeNull();
    expect(await nelContent(app, 'globalThis.SN_MENU.isOpen()')).toBe(false);
    await expect(shell.getByText('Il menu del tasto destro non si è aperto')).toHaveCount(0);
  });

  test('passando a un\'altra scheda', async ({ app, openTab, testServer }) => {
    const altra = await testServer.openReady(openTab, '<!doctype html><body><p>altra</p></body>');
    const { page } = await sitoColRiquadro(openTab, testServer);
    await strato(app);
    await apriLento(app, page);
    await attiva(app, altra.url());
    await page.waitForTimeout(2500);
    expect((await statoDelloStrato(app)).aperto).toBe(false);
    // Tornato alla scheda, niente menu nel documento.
    await attiva(app, page.url());
    await page.waitForTimeout(300);
    expect(await nelContent(app, MENU_NELLA_PAGINA)).toBeNull();
    expect(await nelContent(app, 'globalThis.SN_MENU.isOpen()')).toBe(false);
    expect((await statoDelloStrato(app)).aperto).toBe(false);
  });
});

// Quanto ci mette il menu dal tasto destro a comparire nello strato (criterio 7 di #1055): i numeri finiscono in
// tests/.shots/1055/ e nel pattern.
test('i tempi: nello strato il menu compare ben prima del tetto del guasto', async ({ app, openTab, testServer }) => {
  const { page } = await sitoColRiquadro(openTab, testServer);
  const vista = await strato(app);
  const tempi = [];
  const t = await page.locator('#testo').boundingBox();
  for (let i = 0; i < 9; i++) {
    // Il mousedown del tasto destro: il contextmenu lo prende Filo prima della pagina.
    await page.evaluate(() => {
      window.__t0 = 0;
      const giu = (e) => { if (e.button === 2) { window.__t0 = Date.now(); removeEventListener('mousedown', giu, true); } };
      addEventListener('mousedown', giu, true);
    });
    await vista.evaluate(() => { globalThis.__t1 = 0; const g = () => { if (globalThis.SN_MENU.isOpen()) { globalThis.__t1 = Date.now(); return; } requestAnimationFrame(g); }; requestAnimationFrame(g); });
    await page.mouse.click(t.x + 20 + i, t.y + 8, { button: 'right' });
    await expect.poll(() => vista.evaluate('globalThis.__t1')).toBeGreaterThan(0);
    tempi.push((await vista.evaluate('globalThis.__t1')) - (await page.evaluate(() => window.__t0)));
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await statoDelloStrato(app))?.aperto).toBe(false);
    await page.waitForTimeout(150);
  }
  writeFileSync(`${SHOTS}/tempi-strato.json`, JSON.stringify({ tempi, mediana: mediana(tempi), max: Math.max(...tempi) }));
  console.log(`[#1055] strato: mediana ${mediana(tempi)} ms, massimo ${Math.max(...tempi)} ms, ${tempi.join(' ')}`);
  expect(Math.max(...tempi), 'il tetto del guasto (3 s) deve stare ben sopra il tempo dello strato').toBeLessThan(500);
});
