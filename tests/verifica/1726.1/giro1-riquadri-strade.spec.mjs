// Verifica #1726.1 giro 1: il riquadro toccato mentre carica ha Filo appena il documento c'è, anche nelle strade che le
// prove del lavoro non fanno (srcdoc con una risorsa che non arriva, documento che arriva a pezzi, Privacy massima con
// un'immagine che non arriva, regole strette sugli script anche sulla pagina che lo ospita).

import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { statoDi } from '../../helpers/riquadri.mjs';

const TESTO = '<p id="dentro">Testo dentro il riquadro toccato prima che arrivasse, lungo abbastanza da selezionarlo.</p>';
const RIQUADRO = (extra = '') => `<!doctype html><html><body style="margin:0;padding:16px;font:16px sans-serif">${TESTO}${extra}</body></html>`;
const MAI = '<img src="/mai" width="10" height="10">';

// La pagina crea il riquadro e, se `tocca`, ne legge la finestra subito.
function cornice({ src = '/riquadro', srcdoc = null, tocca = true, nonce = '' } = {}) {
  const n = nonce ? ` nonce="${nonce}"` : '';
  return `<!doctype html><html><body style="margin:0;padding:12px;font:16px sans-serif">
  <p id="fuori">Testo della pagina.</p>
  <script${n}>
    const f = document.createElement('iframe');
    f.id = 'embed'; f.width = 600; f.height = 300;
    ${srcdoc !== null ? `f.srcdoc = ${JSON.stringify(srcdoc)};` : `f.src = ${JSON.stringify(src)};`}
    document.body.appendChild(f);
    ${tocca ? 'window.__tocco = typeof f.contentWindow.document;' : ''}
  </script></body></html>`;
}

async function sito(rotte) {
  const aperte = new Set();
  const server = createServer((req, res) => {
    aperte.add(res);
    const r = rotte[req.url.split('?')[0]];
    if (!r) { if (req.url === '/mai') return; res.writeHead(404); res.end(); return; }
    r(req, res);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return {
    url: `http://127.0.0.1:${server.address().port}/`,
    chiudi: () => new Promise((ok) => { server.closeAllConnections?.(); server.close(ok); }),
  };
}
const html = (corpo, intestazioni = {}, ritardo = 0) => (_req, res) => {
  setTimeout(() => {
    try { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...intestazioni }); res.end(corpo); } catch (_) {}
  }, ritardo).unref?.();
};

async function protezione(openTab, modo) {
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="fp-mode"]', { timeout: 8_000 });
  await sec.locator(`input[name="fp-mode"][value="${modo}"]`).check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
}

const riquadroDi = (page) => page.frames().find((f) => f.parentFrame() === page.mainFrame());
const stato = (page) => riquadroDi(page)?.evaluate(() => document.readyState).catch(() => '') ?? '';

async function menuNelRiquadro(page) {
  const frame = page.frameLocator('#embed');
  await frame.locator('#dentro').click({ button: 'right' });
  const menu = menuDi(frame).locator('.sn-menu');
  await expect(menu).toBeVisible({ timeout: 5000 });
  await expect(menu.getByText('Invia feedback', { exact: true })).toBeAttached();
  await page.keyboard.press('Escape');
}

async function altE(app, page) {
  const frame = page.frameLocator('#embed');
  await frame.locator('#dentro').click({ clickCount: 3 });
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
    for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: 'E', modifiers: ['alt'] });
  });
  await expect.poll(async () => (await statoDi(app, page, '.sn-popup .sn-popup-title', riquadroDi(page)))?.testo, { timeout: 8000 })
    .toBe('Approfondimento');
}

test('riquadro srcdoc toccato con un\'immagine che non arriva mai: il menu di Filo c\'è mentre carica', async ({ openTab }) => {
  test.setTimeout(60_000);
  const s = await sito({ '/': html(cornice({ srcdoc: RIQUADRO(MAI) })) });
  try {
    const page = await openTab(s.url);
    await expect.poll(() => stato(page), { timeout: 15_000 }).toBe('interactive');
    await page.waitForTimeout(2500);
    await menuNelRiquadro(page);
    expect(await stato(page), 'l\'immagine è ancora in arrivo').toBe('interactive');
  } finally { await s.chiudi(); }
});

// Il documento del riquadro arriva a pezzi e non finisce: il testo si vede, Filo deve esserci come in uno non toccato.
for (const tocca of [true, false]) {
  test(`riquadro ${tocca ? 'toccato' : 'non toccato'} il cui documento non finisce mai di arrivare: il menu di Filo c'è`, async ({ openTab }) => {
    test.setTimeout(60_000);
    const s = await sito({
      '/': html(cornice({ tocca })),
      '/riquadro': (_req, res) => {
        setTimeout(() => {
          try {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.write(`<!doctype html><html><body style="margin:0;padding:16px;font:16px sans-serif">${TESTO}${' '.repeat(2048)}`);
          } catch (_) {}
        }, 500).unref?.();
      },
    });
    try {
      const page = await openTab(s.url);
      await expect.poll(() => stato(page), { timeout: 15_000 }).toBe('loading');
      await expect(page.frameLocator('#embed').locator('#dentro')).toBeVisible();
      await page.waitForTimeout(2500);
      await menuNelRiquadro(page);
    } finally { await s.chiudi(); }
  });
}

// Privacy massima: il riquadro inserito da uno script lo copre Filo appena entra; con un'immagine che non arriva mai.
for (const tocca of [false, true]) {
  test(`Privacy massima, riquadro inserito da uno script ${tocca ? 'e toccato' : 'e non toccato dalla pagina'}, immagine che non arriva mai: menu e Alt+E`, async ({ app, openTab }) => {
    test.setTimeout(60_000);
    await protezione(openTab, 'privacy');
    const s = await sito({ '/': html(cornice({ tocca })), '/riquadro': html(RIQUADRO(MAI), {}, 500) });
    try {
      const page = await openTab(s.url);
      await expect.poll(() => stato(page), { timeout: 15_000 }).toBe('interactive');
      await page.waitForTimeout(2500);
      await menuNelRiquadro(page);
      await altE(app, page);
      expect(await stato(page)).toBe('interactive');
    } finally { await s.chiudi(); }
  });
}

// Posta ed editor: le regole strette stanno sulla pagina che ospita E sul riquadro.
test('riquadro toccato con tipi fidati sia sulla pagina sia nel riquadro: menu e Alt+E', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const csp = "script-src 'nonce-n0nc3'; require-trusted-types-for 'script'; trusted-types 'none'; object-src 'none'";
  const s = await sito({
    '/': html(cornice({ nonce: 'n0nc3' }), { 'Content-Security-Policy': csp }),
    '/riquadro': html(RIQUADRO(), { 'Content-Security-Policy': csp }, 500),
  });
  try {
    const page = await openTab(s.url);
    await expect.poll(() => stato(page), { timeout: 15_000 }).toBe('complete');
    expect(await page.evaluate(() => window.__tocco), 'la pagina ha toccato il riquadro').toBe('object');
    await menuNelRiquadro(page);
    await altE(app, page);
  } finally { await s.chiudi(); }
});
