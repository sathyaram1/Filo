// #1055 — di serie il tasto destro apre il menu nello strato sopra la scheda: un riquadro piccolo non lo taglia, un clic
// fuori non arriva alla pagina, uno strato che non risponde lascia il posto al menu nella pagina, l'interruttore delle
// Preferenze torna al menu di prima; sulle pagine di Filo anche, e lì un menu proprio della pagina vince (#1055.1).
// Un menu chiuso prima di comparire non torna come riserva. Regole:
// patterns/il-menu-del-tasto-destro-sta-in-uno-strato-sopra-la-scheda.md

import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';
import { menuDi, paginaDelloStrato, statoDelloStrato } from './helpers/menuContestuale.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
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

// Nel mondo dei content script della scheda davanti: il menu nella pagina (la riserva) si guarda da lì.
function nelContent(app, codice) {
  return app.evaluate(({ BrowserWindow }, { mondo, codice }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    return tm.tabs.find((t) => t.id === tm.activeId).view.webContents.executeJavaScriptInIsolatedWorld(mondo, [{ code: codice }]);
  }, { mondo: MONDO, codice });
}

// menu-dal-sito: la prova cerca il menu nel documento della scheda, dove sta solo la riserva o il menu di prima.
const MENU_NELLA_PAGINA = `(() => {
  const el = globalThis.SN_FILO_UI && globalThis.SN_FILO_UI._test.trova('.sn-menu');
  if (!el || !globalThis.SN_MENU.isOpen()) return null;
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

test.describe('la riserva', () => {
  test('uno strato che non risponde lascia il posto al menu nella pagina, e le sue voci funzionano', async ({ app, shell, openTab, testServer }) => {
    await shell.evaluate(() => window.filoShell.message({ type: 'push_clipboard_entry', entry: { type: 'text', text: 'copiato prima' } }));
    const { page } = await sitoColRiquadro(openTab, testServer);
    await strato(app);
    // Lo strato muto: riceve il menu e non lo disegna mai.
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.strato._apri = async () => {};
    });
    await page.locator('#testo').selectText();
    const t = await page.locator('#testo').boundingBox();
    const prima = Date.now();
    await page.mouse.click(t.x + 20, t.y + 8, { button: 'right' });
    await expect.poll(() => nelContent(app, MENU_NELLA_PAGINA), { timeout: 5000 }).not.toBeNull();
    const dopo = Date.now() - prima;
    expect(dopo, `la riserva è arrivata dopo ${dopo} ms`).toBeGreaterThanOrEqual(1200);
    expect((await statoDelloStrato(app)).aperto).toBe(false);
    // Anche in riserva la cronologia degli appunti non entra nella pagina: Incolla incolla, ma senza le cose copiate prima.
    expect(await nelContent(app, 'globalThis.SN_ACTIONS.getClipboardHistory().then((v) => v.length)')).toBe(0);
    expect(await app.evaluate(async () => (await globalThis.SN_HANDLE_MESSAGE({ type: 'get_clipboard_history' },
      { tab: null, url: 'filo://menu/', isShell: false }))?.items?.length || 0)).toBeGreaterThan(0);
    await page.screenshot({ path: `${SHOTS}/riserva.png` });
    // Copia, dalla riserva: il testo scelto finisce negli appunti.
    await app.evaluate(({ clipboard }) => clipboard.writeText(''));
    await page.waitForTimeout(600);
    // menu-dal-sito: l'icona Copia della riserva, nel documento della scheda.
    const copia = await nelContent(app, `(() => {
      const el = globalThis.SN_FILO_UI._test.trova('.sn-menu-griglia [data-sn-verbo="copy"]');
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    })()`);
    expect(copia, 'la riserva ha l\'icona Copia').not.toBeNull();
    await page.mouse.click(copia.x, copia.y);
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe('testo da copiare');
  });

  test('uno strato che dice di no lascia subito il posto al menu nella pagina', async ({ app, openTab, testServer }) => {
    const { page } = await sitoColRiquadro(openTab, testServer);
    await strato(app);
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.strato.mostra = () => false;
    });
    const t = await page.locator('#testo').boundingBox();
    const prima = Date.now();
    await page.mouse.click(t.x + 20, t.y + 8, { button: 'right' });
    await expect.poll(() => nelContent(app, MENU_NELLA_PAGINA), { timeout: 5000 }).not.toBeNull();
    expect(Date.now() - prima).toBeLessThan(1200);
  });
});

test('l\'interruttore delle Preferenze torna al menu di prima, anche sulle schede già aperte, e lo rimette sopra', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const { page } = await sitoColRiquadro(openTab, testServer);
  await strato(app);
  const pref = await openTab('filo://preferences/preferences.html');
  await expect(pref.locator('#menuNelloStrato')).toBeChecked({ timeout: 15_000 });
  await pref.locator('#menuNelloStrato').scrollIntoViewIfNeeded();
  await pref.screenshot({ path: `${SHOTS}/preferenze.png` });
  await pref.locator('#menuNelloStrato').uncheck();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).menuNelloStrato.enabled)).toBe(false);
  await expect.poll(async () => { const s = await statoDelloStrato(app); return s && !s.acceso && s.vista === null; }).toBe(true);

  // Sulla scheda aperta prima: il menu di prima, nella pagina.
  await app.evaluate(({ BrowserWindow }, url) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.activate(tm.tabs.find((t) => t.view.webContents.getURL() === url).id);
  }, page.url());
  const t = await page.locator('#testo').boundingBox();
  await page.mouse.click(t.x + 20, t.y + 8, { button: 'right' });
  await expect.poll(() => nelContent(app, MENU_NELLA_PAGINA)).not.toBeNull();
  expect(app.windows().some((w) => w.url().startsWith('filo://menu/'))).toBe(false);
  await page.keyboard.press('Escape');
  await expect.poll(() => nelContent(app, MENU_NELLA_PAGINA)).toBeNull();

  // Rimesso sopra la pagina: lo strato rinasce e il menu ci torna.
  await app.evaluate(({ BrowserWindow }, url) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.activate(tm.tabs.find((t) => t.view.webContents.getURL() === url).id);
  }, pref.url());
  await pref.locator('#menuNelloStrato').check();
  await expect.poll(async () => (await statoDelloStrato(app))?.pronta).toBe(true);
  await app.evaluate(({ BrowserWindow }, url) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.activate(tm.tabs.find((t) => t.view.webContents.getURL() === url).id);
  }, page.url());
  await page.mouse.click(t.x + 20, t.y + 8, { button: 'right' });
  await expect.poll(async () => (await statoDelloStrato(app))?.aperto).toBe(true);
  expect(await nelContent(app, MENU_NELLA_PAGINA)).toBeNull();
});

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
    await expect(pref.locator('#menuNelloStrato')).toBeChecked({ timeout: 15_000 });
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
    await pref.locator('#menuNelloStrato').focus();
    await pref.keyboard.press('Shift+F10');
    await expect.poll(async () => (await statoDelloStrato(app))?.aperto).toBe(true);
    await expect(menuDi(pref).principale).toBeVisible();
    expect(await pref.evaluate(MENU_NEL_DOCUMENTO)).toBeNull();
    // Da tastiera il fuoco parte da una voce del menu (#1295), e Esc lo riporta dov'era.
    await expect.poll(() => vista.evaluate(() => !!document.activeElement?.closest?.('.sn-menu'))).toBe(true);
    await vista.keyboard.press('Escape');
    await expect.poll(async () => (await statoDelloStrato(app))?.aperto).toBe(false);
    expect(await pref.evaluate(() => document.activeElement?.id)).toBe('menuNelloStrato');
  });

  test('dove la pagina disegna un menu suo vince il suo; i menu a icone della pagina, dal tasto destro o da un clic, stanno nello strato', async ({ app, openTab }) => {
    const pref = await openTab('filo://preferences/preferences.html');
    await expect(pref.locator('#menuNelloStrato')).toBeChecked({ timeout: 15_000 });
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

// L'utente chiude il menu fra il tasto destro e il disegno (lo strato che finisce di caricare, appena aperto Filo): la
// pagina rinuncia alla riserva, e il menu non ricompare nel documento un secondo e mezzo dopo.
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
    await apriLento(app, page);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(2500);
    expect((await statoDelloStrato(app)).aperto).toBe(false);
    expect(await nelContent(app, MENU_NELLA_PAGINA)).toBeNull();
    expect(await nelContent(app, 'globalThis.SN_MENU.isOpen()')).toBe(false);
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

// Quanto ci mette il menu dal tasto destro a comparire, nello strato e nella pagina (criterio 7 di #1055): i numeri
// finiscono in tests/.shots/1055/ e nel pattern.
async function misura(app, page, nelloStrato, vista) {
  const tempi = [];
  const t = await page.locator('#testo').boundingBox();
  for (let i = 0; i < 9; i++) {
    // Il mousedown del tasto destro: il contextmenu lo prende Filo prima della pagina.
    await page.evaluate(() => {
      window.__t0 = 0;
      const giu = (e) => { if (e.button === 2) { window.__t0 = Date.now(); removeEventListener('mousedown', giu, true); } };
      addEventListener('mousedown', giu, true);
    });
    const guarda = `(() => { globalThis.__t1 = 0; const g = () => { if (globalThis.SN_MENU.isOpen()) { globalThis.__t1 = Date.now(); return; } requestAnimationFrame(g); }; requestAnimationFrame(g); })()`;
    if (nelloStrato) await vista.evaluate(guarda); else await nelContent(app, guarda);
    await page.mouse.click(t.x + 20 + i, t.y + 8, { button: 'right' });
    const fine = () => (nelloStrato ? vista.evaluate('globalThis.__t1') : nelContent(app, 'globalThis.__t1'));
    await expect.poll(fine).toBeGreaterThan(0);
    tempi.push((await fine()) - (await page.evaluate(() => window.__t0)));
    await page.keyboard.press('Escape');
    if (nelloStrato) await expect.poll(async () => (await statoDelloStrato(app))?.aperto).toBe(false);
    else await expect.poll(() => nelContent(app, MENU_NELLA_PAGINA)).toBeNull();
    await page.waitForTimeout(150);
  }
  return tempi;
}

test.describe('i tempi', () => {
  test('nello strato il menu compare ben prima della riserva', async ({ app, openTab, testServer }) => {
    const { page } = await sitoColRiquadro(openTab, testServer);
    const vista = await strato(app);
    const tempi = await misura(app, page, true, vista);
    writeFileSync(`${SHOTS}/tempi-strato.json`, JSON.stringify({ tempi, mediana: mediana(tempi), max: Math.max(...tempi) }));
    console.log(`[#1055] strato: mediana ${mediana(tempi)} ms, massimo ${Math.max(...tempi)} ms, ${tempi.join(' ')}`);
    expect(Math.max(...tempi), 'la riserva (1500 ms) deve stare ben sopra il tempo dello strato').toBeLessThan(500);
  });

  test.describe('menu di prima', () => {
    test.use({ stratoDelMenu: false });
    test('nella pagina, per confronto', async ({ app, openTab, testServer }) => {
      const { page } = await sitoColRiquadro(openTab, testServer);
      const tempi = await misura(app, page, false, null);
      writeFileSync(`${SHOTS}/tempi-pagina.json`, JSON.stringify({ tempi, mediana: mediana(tempi), max: Math.max(...tempi) }));
      console.log(`[#1055] pagina: mediana ${mediana(tempi)} ms, massimo ${Math.max(...tempi)} ms, ${tempi.join(' ')}`);
      expect(tempi.length).toBe(9);
    });
  });
});

// All'avvio la scelta salvata la legge un altro punto del main: spento resta spento anche dopo un riavvio.
test('l\'interruttore spento resta spento dopo un riavvio', async () => {
  test.setTimeout(120_000);
  const userData = cartellaTemporanea('filo-strato-riavvio-');
  const avvia = async () => {
    const app = await electron.launch({
      args: [...argomentiScala, '.'], cwd: APP_ROOT,
      env: { ...process.env, FILO_USER_DATA: userData, FILO_STRATO_MENU: '', NODE_ENV: 'test' },
    });
    await primaFinestra(app);
    await expect.poll(() => app.evaluate(() => typeof globalThis.SN_HANDLE_MESSAGE), { timeout: 15_000 }).toBe('function');
    return app;
  };
  const server = createServer((_q, r) => {
    r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    r.end('<!doctype html><body style="margin:0;font:16px sans-serif"><p id="testo" style="position:absolute;left:100px;top:100px">testo</p></body>');
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const sito = `http://127.0.0.1:${server.address().port}/`;
  try {
    let app = await avvia();
    await expect.poll(async () => (await statoDelloStrato(app))?.acceso, { timeout: 15_000 }).toBe(true);
    await app.evaluate(() => globalThis.SN_HANDLE_MESSAGE({ type: 'update_settings', settings: { menuNelloStrato: { enabled: false } } },
      { tab: { id: 5, url: 'filo://preferences/preferences.html' }, url: 'filo://preferences/preferences.html' }));
    await expect.poll(async () => (await statoDelloStrato(app))?.acceso).toBe(false);
    await chiudiApp(app);

    app = await avvia();
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => !!BrowserWindow.getAllWindows().find((w) => w._filoTabs?.strato)), { timeout: 15_000 }).toBe(true);
    await app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u), sito);
    let page = null;
    await expect.poll(() => Boolean(page = app.windows().find((w) => w.url().startsWith(sito)) || null), { timeout: 15_000 }).toBe(true);
    await page.waitForLoadState('domcontentloaded');
    await page.waitForTimeout(500);
    const s = await statoDelloStrato(app);
    expect(s.acceso).toBe(false);
    expect(s.vista).toBe(null);
    await page.mouse.click(110, 108, { button: 'right' });
    await expect.poll(() => nelContent(app, MENU_NELLA_PAGINA), { timeout: 5000 }).not.toBeNull();
    expect(app.windows().some((w) => w.url().startsWith('filo://menu/'))).toBe(false);
    await chiudiApp(app);
  } finally {
    try { server.close(); } catch (_) {}
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
});
