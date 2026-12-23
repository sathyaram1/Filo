// #2116.3: manda dal riquadro del feedback uno screenshot, come l'utente, e guarda i colori dell'immagine partita.
// Finta è solo la rete (la submit nel main).
import { createServer } from 'node:http';
import { expect } from '../../fixtures/electron.mjs';
import { vistaAvviso, copertura } from '../../helpers/avvisoSito.mjs';
import { paginaDelloStrato } from '../../helpers/riquadri.mjs';

export const ROSA = [255, 0, 200];
export const GRIGIO = [128, 128, 128];
export const ROSA_CSS = 'rgb(255,0,200)';
export const STILE = 'width:240px;height:110px;border:0';
export const VIDEO = `<!doctype html><body style="margin:0;background:${ROSA_CSS}">Il video</body>`;

async function superaAvviso(app) {
  const coperta = async () => (await copertura(app).catch(() => null))?.coperta === true;
  const fine = Date.now() + 3000;
  while (!(await coperta())) { if (Date.now() > fine) return; await new Promise((r) => setTimeout(r, 100)); }
  await (await vistaAvviso(app)).getByRole('button', { name: 'Continua' }).click();
  await expect.poll(coperta, { timeout: 6000 }).toBe(false);
}

export async function apri(app, openTab, testServer, corpo) {
  const page = await openTab(testServer.html(`<!doctype html><meta charset="utf-8"><title>Articolo</title><body style="margin:0"><h1>Articolo</h1>${corpo}</body>`));
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 10_000 });
  await superaAvviso(app);
  await app.evaluate(() => {
    globalThis.__rete = { payload: [] };
    globalThis.SN_FEEDBACK.submit = async (p) => { globalThis.__rete.payload.push(p); return { id: 'fb', seq: 1, failed: [] }; };
  });
  await new Promise((r) => setTimeout(r, 2000));
  return page;
}

/** L'immagine partita (null se è partito il solo testo) e i ms fra «Invia» e la partenza. */
export async function manda(app, page) {
  // Come la voce della barra laterale: un messaggio, che arriva anche a una pagina ancora in caricamento.
  await app.evaluate(({ BrowserWindow }, u) => {
    for (const w of BrowserWindow.getAllWindows()) for (const t of w._filoTabs?.tabs || []) {
      if (t.view?.webContents?.getURL() === u) t.view.webContents.send('filo:broadcast', { type: globalThis.SN_MSG.MSG.TOP_FRAME_COMMAND, surface: 'feedback' });
    }
  }, page.url());
  const strato = await paginaDelloStrato(app, page);
  await strato.locator('.sn-fb-text').fill('Il video non parte');
  await strato.locator('.sn-fb-clear').click();
  const da = Date.now();
  await strato.locator('.sn-fb-send').click();
  await expect.poll(() => app.evaluate(() => globalThis.__rete.payload.length), { timeout: 30_000, intervals: [50] }).toBe(1);
  const ms = Date.now() - da;
  const img = await app.evaluate(() => globalThis.__rete.payload[0].images.map((x) => x.dataUrl));
  return { url: img[0] || null, ms };
}

/** La parte del rettangolo r (px della pagina) che nell'immagine ha il colore c, da 0 a 1. */
export async function quota(app, page, url, r, c) {
  const w = await page.evaluate(() => [innerWidth, innerHeight]);
  return app.evaluate(({ nativeImage }, { url: u, r: q, c: k, w: [W, H] }) => {
    const img = nativeImage.createFromDataURL(u); const { width, height } = img.getSize(); const b = img.toBitmap();
    const sx = width / W, sy = height / H; let n = 0, t = 0;
    for (let y = Math.round((q.y + 3) * sy); y < Math.round((q.y + q.height - 3) * sy); y++) {
      for (let x = Math.round((q.x + 3) * sx); x < Math.round((q.x + q.width - 3) * sx); x++) {
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const i = (y * width + x) * 4; t++;
        if (Math.abs(b[i + 2] - k[0]) <= 30 && Math.abs(b[i + 1] - k[1]) <= 30 && Math.abs(b[i] - k[2]) <= 30) n++;
      }
    }
    return Number((n / t).toFixed(3));
  }, { url, r, c, w });
}

/** Un server che accetta la richiesta e non risponde mai. */
export async function serverMuto() {
  const s = createServer(() => {});
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return { indirizzo: `http://sito-pubblico.test:${s.address().port}/x`, chiudi: () => { s.closeAllConnections(); s.close(); } };
}
