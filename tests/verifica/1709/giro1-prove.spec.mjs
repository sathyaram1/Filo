// Verifica #1709 giro 1: rotella su menu di pagina e immagine, selezione fatta col mouse, pagina scorsa, zoom, textarea.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi, paginaDelloStrato, statoDelloStrato } from '../../helpers/menuContestuale.mjs';

const RIGA = 24;

async function apriPagina(openTab, testServer, html) {
  const page = await testServer.openReady(openTab, html);
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  return page;
}
async function pronto(app) {
  await paginaDelloStrato(app);
  await expect.poll(async () => (await statoDelloStrato(app))?.pronta).toBe(true);
}
const chiuso = (app) => expect.poll(async () => { const s = await statoDelloStrato(app); return !!s && !s.aperto && !s.visibile; }).toBe(true);
const interseca = (m, r) => m.x < r.x + r.w && m.x + m.width > r.x && m.y < r.y + r.h && m.y + m.height > r.y;

async function menuFermo(page) {
  const principale = menuDi(page).principale;
  await expect(principale).toBeVisible();
  let prima = null; let b = null;
  await expect.poll(async () => {
    b = await principale.boundingBox();
    const fermo = !!prima && !!b && ['x', 'y', 'width', 'height'].every((k) => Math.abs(prima[k] - b[k]) < 0.5);
    prima = b;
    return fermo;
  }, { intervals: [250] }).toBe(true);
  return b;
}
function rettangoli(page) {
  return page.evaluate(() => {
    const r = getSelection().getRangeAt(0);
    const rects = [...r.getClientRects()].filter((x) => x.width > 0 && x.height > 0).map((x) => ({ x: x.left, y: x.top, w: x.width, h: x.height }));
    const b = r.getBoundingClientRect();
    return { rects, top: b.top, bottom: b.bottom, testo: getSelection().toString() };
  });
}

const PAGINA = `<!doctype html><body style="margin:0;font:18px/${RIGA}px sans-serif">
  <div style="height:600px"></div>
  <p id="due" style="margin:0 40px;width:360px">Prima riga di un testo che va a capo su due righe soltanto qui.</p>
  <div style="height:2000px"></div></body>`;

test.describe('verifica #1709', () => {
  for (const tipo of ['pagina', 'immagine']) {
    test(`rotella lontano dal menu di una ${tipo}: chiude e scorre al primo giro`, async ({ app, openTab, testServer }) => {
      await pronto(app);
      const page = await apriPagina(openTab, testServer, `<!doctype html><body style="margin:0;font:16px sans-serif">
        <img id="img" width="120" height="80" style="margin:60px;display:block" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='80'%3E%3Crect width='120' height='80' fill='orange'/%3E%3C/svg%3E">
        <p id="txt" style="margin:60px">testo semplice</p><div style="height:4000px"></div></body>`);
      const dove = tipo === 'immagine' ? '#img' : 'body';
      if (tipo === 'immagine') await page.locator(dove).click({ button: 'right' });
      else await page.mouse.click(400, 300, { button: 'right' });
      await expect(menuDi(page).principale).toBeVisible();
      const strato = menuDi(page).superficie;
      await strato.mouse.move(900, 550);
      await strato.mouse.wheel(0, 400);
      await chiuso(app);
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    });
  }

  test('selezione fatta col mouse su due righe, pagina scorsa: il menu non la copre e resta vicino', async ({ app, openTab, testServer }) => {
    await pronto(app);
    const page = await apriPagina(openTab, testServer, PAGINA);
    await page.evaluate(() => window.scrollTo(0, 400));
    const p = await page.locator('#due').boundingBox();
    await page.mouse.move(p.x + 60, p.y + 10);
    await page.mouse.down();
    await page.mouse.move(p.x + 200, p.y + RIGA + 10, { steps: 8 });
    await page.mouse.up();
    const s = await rettangoli(page);
    expect(s.rects.length).toBeGreaterThanOrEqual(2);
    const px = p.x + 120; const py = p.y + 10;
    await page.mouse.click(px, py, { button: 'right' });
    const b = await menuFermo(page);
    for (const r of s.rects) expect(interseca(b, r), `menu ${JSON.stringify(b)} sopra ${JSON.stringify(r)}`).toBe(false);
    expect(Math.abs(b.y - py) <= 3 * RIGA || Math.abs(b.y + b.height - py) <= 3 * RIGA).toBe(true);
    expect(await page.evaluate(() => getSelection().toString())).toBe(s.testo);
  });

  test('pagina ingrandita al 150%: il menu si apre sotto la riga selezionata senza coprirla', async ({ app, openTab, testServer }) => {
    await pronto(app);
    const page = await apriPagina(openTab, testServer, `<!doctype html><body style="margin:0;font:18px/${RIGA}px sans-serif">
      <p id="riga" style="margin:120px 40px 0">Una frase da selezionare in mezzo alla riga, con altre parole.</p><div style="height:2000px"></div></body>`);
    await app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      tm.tabs.find((t) => t.id === tm.activeId).view.webContents.setZoomFactor(1.5);
    });
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBeLessThan(1000);
    const s = await page.evaluate(() => {
      const el = document.querySelector('#riga');
      const r = document.createRange();
      r.setStart(el.firstChild, 4); r.setEnd(el.firstChild, 26);
      getSelection().removeAllRanges(); getSelection().addRange(r);
      const b = r.getBoundingClientRect();
      return { x: b.left + b.width / 2, y: b.top + b.height / 2, rects: [...r.getClientRects()].map((x) => ({ x: x.left, y: x.top, w: x.width, h: x.height })) };
    });
    await page.mouse.click(s.x, s.y, { button: 'right' });
    const b = await menuFermo(page);
    const z = 1.5;
    for (const r of s.rects) {
      const rz = { x: r.x * z, y: r.y * z, w: r.w * z, h: r.h * z };
      expect(interseca(b, rz), `menu ${JSON.stringify(b)} sopra ${JSON.stringify(rz)}`).toBe(false);
      expect(b.y, 'sotto la riga').toBeGreaterThanOrEqual(rz.y + rz.h - 1);
    }
  });

  test('testo selezionato in un campo di testo: il menu si apre e non lo copre', async ({ app, openTab, testServer }) => {
    await pronto(app);
    const page = await apriPagina(openTab, testServer, `<!doctype html><body style="margin:0;font:18px/${RIGA}px sans-serif">
      <textarea id="t" style="margin:120px 40px 0;width:600px;height:200px;font:18px/${RIGA}px sans-serif">Una frase scritta nel campo da selezionare</textarea></body>`);
    await page.locator('#t').focus();
    await page.evaluate(() => document.querySelector('#t').setSelectionRange(4, 25));
    const t = await page.locator('#t').boundingBox();
    const px = t.x + 120; const py = t.y + 12;
    await page.mouse.click(px, py, { button: 'right' });
    const b = await menuFermo(page);
    expect(b.y, `menu a ${b.y}, riga del campo da ${t.y} a ${t.y + RIGA + 4}`).toBeGreaterThanOrEqual(t.y + RIGA);
  });
});
