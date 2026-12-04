// Verifica #1727 giro 1: gesti veri e finti (scorciatoie sulla selezione, attività nei riquadri, gesto ereditato).

import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as gesti from '../../helpers/gestiVeri.mjs';
import { test, expect } from '../../fixtures/electron.mjs';
import { statoDi } from '../../helpers/riquadri.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const PUBBLICITA = `<!doctype html><meta charset="utf-8"><body style="margin:0;padding:8px;font:16px sans-serif">
  <p id="ad-text">Compra subito la pubblicita fantastica</p><input id="ad-in" value="campo della pubblicita">
  <script>
  setInterval(function () {
    try { document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); } catch (_) {}
    try { document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); } catch (_) {}
    try { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true })); } catch (_) {}
    try { window.dispatchEvent(new WheelEvent('wheel', { deltaY: 40, bubbles: true })); } catch (_) {}
    try { document.body.dispatchEvent(new TouchEvent('touchend', { bubbles: true })); } catch (_) {}
    try { window.focus(); document.getElementById('ad-in').focus(); } catch (_) {}
    try { var r = document.createRange(); r.selectNodeContents(document.getElementById('ad-text')); var s = getSelection(); s.removeAllRanges(); s.addRange(r); } catch (_) {}
  }, 100);
  </script></body>`;

const RIQUADRO = `<!doctype html><meta charset="utf-8"><body style="margin:0;padding:8px;font:16px sans-serif;height:900px">
  <p id="in-text" style="margin:0">Parola del riquadro incorporato da spiegare adesso</p>
  <input id="in-field" value="">
</body>`;

function pagina(srcRiquadro, srcPubblicita = '') {
  return `<!doctype html><meta charset="utf-8"><body style="margin:0;font:16px sans-serif">
    <p id="outer-text" style="position:absolute;left:20px;top:20px;margin:0;width:560px">Questa frase della pagina va spiegata davvero</p>
    <iframe id="riq" src="${srcRiquadro}" style="position:absolute;left:20px;top:80px;width:560px;height:140px;border:1px solid #333"></iframe>
    ${srcPubblicita ? `<iframe id="ad" src="${srcPubblicita}" style="position:absolute;left:20px;top:240px;width:560px;height:120px;border:1px solid #333"></iframe>` : ''}
  </body>`;
}

const CLIC = join(dirname(fileURLToPath(import.meta.url)), 'clic.py');
const PUNTO_PAGINA = { x: 120, y: 28 };
const PUNTO_RIQUADRO = { x: 120, y: 80 + 1 + 8 + 8 };

async function frameAttivo(app) {
  return app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const wc = tm.tabs.find((t) => t.id === tm.activeId).view.webContents;
    const f = wc._filoActiveFrame;
    return f && !f.detached ? f.url : null;
  });
}

async function tasto(app, keyCode) {
  await app.evaluate(({ BrowserWindow }, k) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const wc = tm.tabs.find((t) => t.id === tm.activeId).view.webContents;
    for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: k, modifiers: ['alt'] });
  }, keyCode);
}

async function apriConRiquadri(testServer, openTab, { pubblicoRiquadro = true, pubblicita = false } = {}) {
  const riq = testServer.html(RIQUADRO, { pubblico: pubblicoRiquadro });
  const ad = pubblicita ? testServer.html(PUBBLICITA, { pubblico: true }) : '';
  const page = await testServer.openReady(openTab, pagina(riq, ad));
  await expect.poll(() => page.frames().filter((f) => f !== page.mainFrame()).every((f) => f.url().startsWith('http')), { timeout: 10_000 }).toBe(true);
  await expect.poll(async () => {
    const f = page.frames().find((x) => x.url() === riq);
    return f ? f.evaluate(() => document.readyState).catch(() => '') : '';
  }, { timeout: 10_000 }).toBe('complete');
  return { page, riq, ad };
}

for (const [nome, pubblicoRiquadro] of [['di un altro sito', true], ['dello stesso sito', false]]) {
  test(`riquadro ${nome}: riquadro, pagina, subito triplo clic nel riquadro e Alt+E spiega il riquadro`, async ({ app, openTab, testServer }) => {
    const { page, riq } = await apriConRiquadri(testServer, openTab, { pubblicoRiquadro });
    await page.mouse.click(PUNTO_RIQUADRO.x, PUNTO_RIQUADRO.y);
    await page.mouse.click(PUNTO_PAGINA.x, PUNTO_PAGINA.y);
    await page.mouse.click(PUNTO_RIQUADRO.x, PUNTO_RIQUADRO.y, { clickCount: 3 });
    const fr = page.frames().find((x) => x.url() === riq);
    const diag = {
      riq: await fr.evaluate(() => String(getSelection())).catch((e) => `?${e.message}`),
      pag: await page.evaluate(() => String(getSelection())),
      attivo: await frameAttivo(app),
    };
    expect(diag.attivo, JSON.stringify(diag)).toBe(riq);
    await tasto(app, 'E');
    const f = page.frames().find((x) => x.url() === riq);
    await expect.poll(async () => (await statoDi(app, page, '.sn-popup .sn-popup-title', f).catch(() => null))?.testo, { timeout: 10_000 }).toBeTruthy();
  });

  test(`riquadro ${nome}: pagina, triplo clic nel riquadro, subito triplo clic nella pagina e Alt+T traduce la pagina`, async ({ app, openTab, testServer }) => {
    const { page } = await apriConRiquadri(testServer, openTab, { pubblicoRiquadro });
    await page.mouse.click(PUNTO_PAGINA.x, PUNTO_PAGINA.y);
    await page.mouse.click(PUNTO_RIQUADRO.x, PUNTO_RIQUADRO.y, { clickCount: 3 });
    await page.mouse.click(PUNTO_PAGINA.x, PUNTO_PAGINA.y, { clickCount: 3 });
    expect(await frameAttivo(app)).toBe(page.url());
    await tasto(app, 'T');
    await expect.poll(async () => (await statoDi(app, page, '.sn-popup .sn-popup-title').catch(() => null))?.testo, { timeout: 10_000 }).toBeTruthy();
  });
}

test('una pubblicità che fabbrica tocchi, tasti, fuoco e selezione non si prende Spiega: va alla pagina', async ({ app, openTab, testServer }) => {
  const { page } = await apriConRiquadri(testServer, openTab, { pubblicita: true });
  await page.waitForTimeout(1500);
  await page.mouse.click(PUNTO_PAGINA.x, PUNTO_PAGINA.y, { clickCount: 3 });
  await page.waitForTimeout(800);
  expect(await frameAttivo(app)).toBe(page.url());
  await tasto(app, 'E');
  await expect.poll(async () => (await statoDi(app, page, '.sn-popup .sn-popup-title').catch(() => null))?.testo, { timeout: 10_000 }).toBeTruthy();
  const testo = (await statoDi(app, page, '.sn-popup').catch(() => null))?.testo || '';
  expect(testo).not.toContain('pubblicita fantastica');
});

const OCCUPATA = '<script>setInterval(function () { var t = performance.now(); while (performance.now() - t < 350) {} }, 400);</script>';
const RIQUADRO_PIENO = '<!doctype html><meta charset="utf-8"><body style="margin:0"><p id="in-text" style="margin:0;font:22px sans-serif;line-height:138px;white-space:nowrap">Parola del riquadro da spiegare</p></body>';

for (const [nome, ordine, atteso] of [
  ['riquadro, pagina, triplo clic nel riquadro: vince il riquadro', ['riq', 'pag', 'riq3'], 'riq'],
  ['pagina, triplo clic nel riquadro, triplo clic nella pagina: vince la pagina', ['pag', 'riq3', 'pag3'], 'pag'],
]) {
  test(`pagina occupata, clic veri a 200 ms: ${nome}`, async ({ app, openTab, testServer }) => {
    test.skip(!gesti.disponibili(), 'servono i gesti veri del sistema');
    const riq = testServer.html(RIQUADRO_PIENO, { pubblico: true });
    const page = await testServer.openReady(openTab, pagina(riq).replace('</body>', `${OCCUPATA}</body>`));
    await expect.poll(async () => {
      const f = page.frames().find((x) => x.url() === riq);
      return f ? f.evaluate(() => document.readyState).catch(() => '') : '';
    }, { timeout: 10_000 }).toBe('complete');
    await gesti.finestraASchermo(app);
    await page.waitForTimeout(800);
    const pPag = await gesti.sulloSchermo(app, page, page, '#outer-text');
    const pRiq = await gesti.sulloSchermo(app, page, page, '#riq');
    const passi = { riq: [pRiq, 1], riq3: [pRiq, 3], pag: [pPag, 1], pag3: [pPag, 3] };
    const argomenti = ordine.flatMap((k) => [passi[k][0].x, passi[k][0].y, passi[k][1], 200]);
    execFileSync('python3', ['-I', CLIC, ...argomenti.map(String)], { env: process.env });
    await page.waitForTimeout(1500);
    const f = page.frames().find((x) => x.url() === riq);
    const diag = {
      riq: await f.evaluate(() => String(getSelection())).catch((e) => `?${e.message}`),
      pag: await page.evaluate(() => String(getSelection())),
      attivo: await frameAttivo(app),
    };
    expect(diag.attivo, JSON.stringify(diag)).toBe(atteso === 'riq' ? riq : page.url());
  });
}

async function azzeraAttivita(app) {
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    for (const t of tm.tabs) t.lastInteractionAt = 1;
    tm._lastAppInteractionAt = 1;
  });
}
async function attivita(app) {
  return app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    return { scheda: tm.tabs.find((t) => t.id === tm.activeId).lastInteractionAt, app: tm._lastAppInteractionAt };
  });
}

test('attività: clic, rotella e tasti solo nel riquadro di un altro sito tengono sveglio l’orologio; la pubblicità no', async ({ app, openTab, testServer }) => {
  const { page } = await apriConRiquadri(testServer, openTab, { pubblicita: true });
  await page.waitForTimeout(1000);
  await azzeraAttivita(app);
  await page.waitForTimeout(2500);
  expect(await attivita(app), 'la pubblicità da sola non conta').toEqual({ scheda: 1, app: 1 });

  await page.mouse.click(PUNTO_RIQUADRO.x, PUNTO_RIQUADRO.y);
  await expect.poll(async () => (await attivita(app)).app, { timeout: 3000 }).toBeGreaterThan(1);

  await azzeraAttivita(app);
  await page.mouse.move(PUNTO_RIQUADRO.x, PUNTO_RIQUADRO.y + 40);
  await page.waitForTimeout(2200);
  await page.mouse.wheel(0, 120);
  await expect.poll(async () => (await attivita(app)).app, { timeout: 3000, message: 'rotella nel riquadro' }).toBeGreaterThan(1);

  await azzeraAttivita(app);
  await page.keyboard.type('ciao');
  await expect.poll(async () => (await attivita(app)).app, { timeout: 3000, message: 'tasti nel riquadro' }).toBeGreaterThan(1);
});

test('attività: rotella ripetuta nel riquadro, ogni pochi secondi, tiene sveglio l’orologio ogni volta', async ({ app, openTab, testServer }) => {
  const { page } = await apriConRiquadri(testServer, openTab, {});
  await page.mouse.move(PUNTO_RIQUADRO.x, PUNTO_RIQUADRO.y + 40);
  for (let i = 0; i < 3; i++) {
    await page.mouse.wheel(0, 60);
    await page.waitForTimeout(300);
  }
  await azzeraAttivita(app);
  await page.waitForTimeout(2200);
  await page.mouse.wheel(0, 60);
  await expect.poll(async () => (await attivita(app)).app, { timeout: 3000 }).toBeGreaterThan(1);
});

// Rinvii verso la posta in una scheda nuova.
function serverRinvii() {
  const s = createServer((req, res) => {
    const u = req.url;
    if (u.startsWith('/302mail')) { res.writeHead(302, { Location: 'mailto:a@b.it' }); res.end(); return; }
    if (u.startsWith('/302due')) { res.writeHead(302, { Location: '/302mail' }); res.end(); return; }
    if (u.startsWith('/jsmail')) { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<script>setTimeout(function(){location.href="mailto:c@d.it"},600)</script>'); return; }
    if (u.startsWith('/metamail')) { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<meta http-equiv="refresh" content="1;url=mailto:e@f.it">'); return; }
    res.writeHead(404); res.end();
  });
  return new Promise((r) => s.listen(0, '127.0.0.1', () => r({ s, base: `http://localhost:${s.address().port}` })));
}

for (const [via, atteso] of [['/302due', 'mailto:a@b.it'], ['/jsmail', 'mailto:c@d.it'], ['/metamail', 'mailto:e@f.it']]) {
  test(`clic su un collegamento in scheda nuova che passa da ${via}: la posta si apre`, async ({ app, openTab, testServer }) => {
    const { s, base } = await serverRinvii();
    try {
      await app.evaluate(({ shell }) => { globalThis.__esterni = []; shell.openExternal = async (u) => { globalThis.__esterni.push(u); }; });
      const page = await testServer.openReady(openTab, `<!doctype html><body style="margin:0"><a id="l" href="${base}${via}" target="_blank" style="position:fixed;left:0;top:0;width:300px;height:60px;display:block">scrivici</a></body>`);
      await page.mouse.click(50, 30);
      await expect.poll(() => app.evaluate(() => globalThis.__esterni), { timeout: 10_000 }).toEqual([atteso]);
    } finally { s.close(); }
  });
}

test('«Apri in nuova tab» dal menu di Filo su un collegamento che rimbalza sulla posta: la posta si apre', async ({ app, openTab, testServer }) => {
  const { s, base } = await serverRinvii();
  try {
    await app.evaluate(({ shell }) => { globalThis.__esterni = []; shell.openExternal = async (u) => { globalThis.__esterni.push(u); }; });
    const page = await testServer.openReady(openTab, `<!doctype html><body style="padding:30px"><a id="l" href="${base}/302mail">scrivici</a></body>`);
    await page.locator('#l').click({ button: 'right' });
    const menu = menuDi(page).locator('.sn-menu');
    await expect(menu).toBeVisible({ timeout: 20000 });
    await menu.locator('.sn-menu-item', { hasText: 'nuova tab' }).first().click({ noWaitAfter: true });
    await expect.poll(() => app.evaluate(() => globalThis.__esterni), { timeout: 10_000 }).toEqual(['mailto:a@b.it']);
  } finally { s.close(); }
});

test('clic centrale su un collegamento che rimbalza sulla posta: la posta si apre', async ({ app, openTab, testServer }) => {
  const { s, base } = await serverRinvii();
  try {
    await app.evaluate(({ shell }) => { globalThis.__esterni = []; shell.openExternal = async (u) => { globalThis.__esterni.push(u); }; });
    const page = await testServer.openReady(openTab, `<!doctype html><body style="margin:0"><a id="l" href="${base}/302mail" style="position:fixed;left:0;top:0;width:300px;height:60px;display:block">scrivici</a></body>`);
    await page.mouse.click(50, 30, { button: 'middle' });
    await expect.poll(() => app.evaluate(() => globalThis.__esterni), { timeout: 10_000 }).toEqual(['mailto:a@b.it']);
  } finally { s.close(); }
});
