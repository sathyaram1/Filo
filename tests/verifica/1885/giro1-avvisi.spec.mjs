// #1885 giro 1 — gli avvisi partiti da un riquadro sopra un sito non finiscono sotto la carta della barra.

import { test, expect } from '../../fixtures/electron.mjs';
import { nelMondoDiFilo, statoDi, paginaDelloStrato } from '../../helpers/riquadri.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const finestra = (app) => app.evaluate(({ BrowserWindow }) => {
  const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
  const tm = win._filoTabs;
  const v = tm.avvisi.vista;
  return {
    vista: v ? v.getBounds() : null,
    visibile: !!v && v.getVisible(),
    scheda: tm.tabs.find((t) => t.id === tm.activeId).view.getBounds(),
  };
});

async function carte(app, vista) {
  const g = await finestra(app);
  if (!g.visibile || !g.vista || !g.vista.height) return [];
  const rr = await vista.evaluate(() => [...document.querySelectorAll('.shell-notif.show')].map((c) => {
    const b = c.getBoundingClientRect();
    return { x: b.left, y: b.top, r: b.right, b: b.bottom, t: c.textContent };
  }));
  console.log('carte:', JSON.stringify(rr.map((c) => String(c.t).slice(0, 60))));
  return rr.filter((c) => String(c.t).includes('Scaricato')).map((c) => ({
    x: g.vista.x + Math.max(0, c.x), y: g.vista.y + Math.max(0, c.y),
    r: g.vista.x + Math.min(g.vista.width, c.r), b: g.vista.y + Math.min(g.vista.height, c.b),
  })).filter((c) => c.r > c.x && c.b > c.y);
}

// Gli avvisi dello strato che contengono `testo`, in coordinate della finestra.
async function avvisiDelloStrato(app, page, testo) {
  const g = await finestra(app);
  const strato = await paginaDelloStrato(app, page);
  const rr = await strato.evaluate((t) => {
    const out = [];
    const cerca = (radice) => {
      for (const el of radice.querySelectorAll('.sn-toast')) {
        if (!String(el.textContent).includes(t)) continue;
        const b = el.getBoundingClientRect();
        out.push({ x: b.left, y: b.top, r: b.right, b: b.bottom });
      }
      for (const el of radice.querySelectorAll('*')) if (el.shadowRoot) cerca(el.shadowRoot);
    };
    cerca(document);
    return out;
  }, testo);
  let viaFilo = [];
  if (!rr.length) {
    // In un'ombra chiusa: lo chiede al mondo dei content script.
    viaFilo = await app.evaluate(async ({ BrowserWindow }, { u, t }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      const tab = w._filoTabs.tabs.find((x) => x.view?.webContents?.getURL() === u);
      const s = w._filoTabs.riquadri.strati.get(tab.view.webContents);
      const { MONDO } = require(require('node:path').join(process.cwd(), 'src/preload/mondo-esente.js'));
      return s.vista.webContents.executeJavaScriptInIsolatedWorld(MONDO, [{ code: `(() => {
        const T = globalThis.SN_FILO_UI && globalThis.SN_FILO_UI._test;
        const tutti = T ? T.trovaTutti('.sn-toast') : [];
        return [...tutti].filter((e) => String(e.textContent).includes(${JSON.stringify(t)})).map((e) => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, r: b.right, b: b.bottom }; });
      })()` }]);
    }, { u: page.url(), t: testo }).catch((e) => { console.log('viaFilo', String(e)); return []; });
  }
  return [...rr, ...viaFilo].map((c) => ({ x: g.scheda.x + c.x, y: g.scheda.y + c.y, r: g.scheda.x + c.r, b: g.scheda.y + c.b }));
}

const interseca = (a, b) => a.x < b.r && b.x < a.r && a.y < b.b && b.y < a.b;

async function reteFinta(app) {
  await app.evaluate(() => {
    globalThis.__rete = { payload: [] };
    globalThis.SN_FEEDBACK.submit = async (p) => {
      globalThis.__rete.payload.push(p);
      return { id: `fb-${globalThis.__rete.payload.length}`, seq: 1, failed: [], consegnato: true };
    };
  });
}

const cartaDownload = (shell) => shell.evaluate(() => window.filoNotify('Scaricato: Fattura_Energia_Elettrica_settembre_2026.pdf', {
  durationSec: 0, actions: [{ label: 'Apri file', onClick: () => {} }, { label: 'Apri cartella', onClick: () => {} }],
}));

const PAGINA = '<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;padding:40px;font:16px sans-serif"><p>Una pagina.</p>'
  + '<textarea id="campo" style="width:400px;height:80px">Un testo con un erore.</textarea></body></html>';

async function mandaFeedback(app, p) {
  const strato = await paginaDelloStrato(app, p);
  await expect(strato.locator('.sn-fb-modal')).toBeVisible();
  await strato.locator('.sn-fb-text').fill('ciao');
  await strato.locator('.sn-fb-send').click();
  await expect.poll(() => app.evaluate(() => globalThis.__rete.payload.length), { timeout: 15_000 }).toBe(1);
}

async function grazieNonSotto(app, p, vista, testo) {
  let ultimo = null;
  await expect.poll(async () => {
    const [c] = await carte(app, vista);
    const t = await avvisiDelloStrato(app, p, testo);
    ultimo = { carta: c, avvisi: t };
    return !!c && t.length > 0 && t.every((x) => !interseca(x, c));
  }, { timeout: 6000, message: 'l\'avviso finisce sotto la carta' }).toBe(true).catch((e) => { console.log(JSON.stringify(ultimo)); throw e; });
  // L'avviso si vede: sta dentro la cornice dello strato, che è a schermo, anche a riquadro chiuso.
  await p.waitForTimeout(1200);
  const st = await app.evaluate(({ BrowserWindow }, u) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const t = w._filoTabs.tabs.find((x) => x.view?.webContents?.getURL() === u);
    return w._filoTabs.riquadri.stato(t.view.webContents);
  }, p.url());
  const [a] = await avvisiDelloStrato(app, p, testo);
  console.log('stato strato', JSON.stringify(st), 'avviso', JSON.stringify(a));
  expect(a, 'l\'avviso è ancora lì').toBeTruthy();
  expect(st.visibile).toBe(true);
  const c = st.cornice;
  const strato = await paginaDelloStrato(app, p);
  await strato.screenshot({ path: `tests/.shots/1885-avviso-${testo}.png` }).catch(() => {});
  expect(a.x >= c.x - 1 && a.r <= c.x + c.width + 1 && a.y >= c.y - 1 && a.b <= c.y + c.height + 1, 'l\'avviso sta nella cornice').toBe(true);
}

test('carta prima, poi feedback su un sito: il «Grazie» non sta sotto la carta', async ({ app, openTab, testServer, shell, avvisi }) => {
  test.setTimeout(90_000);
  const p = await testServer.openReady(openTab, PAGINA);
  await reteFinta(app);
  await cartaDownload(shell);
  const vista = await avvisi();
  await expect.poll(async () => (await carte(app, vista)).length, { timeout: 5000 }).toBe(1);
  await nelMondoDiFilo(app, p, () => globalThis.SN_FEEDBACK_UI.open());
  await mandaFeedback(app, p);
  await grazieNonSotto(app, p, vista, 'Grazie');
});

test('feedback aperto, poi la carta arriva: il «Grazie» non sta sotto la carta', async ({ app, openTab, testServer, shell, avvisi }) => {
  test.setTimeout(90_000);
  const p = await testServer.openReady(openTab, PAGINA);
  await reteFinta(app);
  await nelMondoDiFilo(app, p, () => globalThis.SN_FEEDBACK_UI.open());
  await paginaDelloStrato(app, p);
  await cartaDownload(shell);
  const vista = await avvisi();
  await mandaFeedback(app, p);
  await grazieNonSotto(app, p, vista, 'Grazie');
});

test('carta prima, poi «Copia» della Modifica: «Copiato» non sta sotto la carta', async ({ app, openTab, testServer, shell, avvisi }) => {
  test.setTimeout(90_000);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.EDIT_TEXT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const orig = globalThis.SN_PROVIDER_OPENROUTER;
    globalThis.SN_PROVIDER_OPENROUTER = { ...orig, complete: async () => ({ text: 'Testo riscritto per bene.', usage: {} }),
      streamComplete: async ({ onDelta }) => { onDelta('Testo riscritto per bene.'); return { text: 'Testo riscritto per bene.', usage: {} }; } };
  });
  const p = await testServer.openReady(openTab, PAGINA);
  await cartaDownload(shell);
  const vista = await avvisi();
  await expect.poll(async () => (await carte(app, vista)).length, { timeout: 5000 }).toBe(1);
  await p.evaluate(() => { const t = document.querySelector('#campo'); t.focus(); t.select(); });
  await p.locator('#campo').click({ button: 'right' });
  await expect(menuDi(p).locator('.sn-menu')).toBeVisible({ timeout: 10_000 });
  await menuDi(p).locator('.sn-menu .sn-menu-item', { hasText: 'Modifica' }).click();
  const strato = await paginaDelloStrato(app, p);
  await expect.poll(() => statoDi(app, p, '.sn-editbox-instruction')).not.toBeNull();
  await strato.locator('.sn-editbox-instruction').fill('correggi');
  await strato.keyboard.press('Enter');
  await expect.poll(async () => (await statoDi(app, p, '.sn-editbox-proposed'))?.testo || '', { timeout: 10_000 }).toContain('riscritto');
  await strato.locator('.sn-editbox-copy').click();
  await grazieNonSotto(app, p, vista, 'opiato');
});
