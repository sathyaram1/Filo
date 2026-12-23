// #2116.3 giro 1: lo screenshot del feedback coi contenuti di altri siti in vista, mandato dal riquadro come fa l'utente.
// Finta è solo la rete (la submit nel main).
import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';
import { vistaAvviso, copertura } from '../../helpers/avvisoSito.mjs';
import { nelMondoDiFilo, paginaDelloStrato } from '../../helpers/riquadri.mjs';

const ROSA = [255, 0, 200];
const GRIGIO = [128, 128, 128];
const ROSA_CSS = 'rgb(255,0,200)';
const STILE = 'width:220px;height:110px;border:0';
const ROSATO = `<!doctype html><body style="margin:0;background:${ROSA_CSS}">Il video</body>`;

async function reteFinta(app) {
  await app.evaluate(() => {
    globalThis.__rete = { payload: [] };
    globalThis.SN_FEEDBACK.submit = async (p) => { globalThis.__rete.payload.push(p); return { id: 'fb', seq: 1, failed: [] }; };
  });
}

async function superaAvviso(app) {
  const coperta = async () => (await copertura(app).catch(() => null))?.coperta === true;
  const fine = Date.now() + 3000;
  while (!(await coperta())) { if (Date.now() > fine) return; await new Promise((r) => setTimeout(r, 100)); }
  await (await vistaAvviso(app)).getByRole('button', { name: 'Continua' }).click();
  await expect.poll(coperta, { timeout: 6000 }).toBe(false);
}

async function apri(app, openTab, testServer, corpo) {
  const page = await openTab(testServer.html(`<!doctype html><meta charset="utf-8"><title>Articolo</title><body style="margin:0"><h1>Articolo</h1>${corpo}</body>`));
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 10_000 });
  await superaAvviso(app);
  await reteFinta(app);
  await new Promise((r) => setTimeout(r, 1500));
  return page;
}

// L'immagine partita (null se non parte) e quanto è rimasto nascosto o fermo il riquadro dopo «Invia».
async function manda(app, page) {
  await nelMondoDiFilo(app, page, () => globalThis.SN_FEEDBACK_UI.open());
  const strato = await paginaDelloStrato(app, page);
  await strato.locator('.sn-fb-text').fill('Il video non parte');
  await strato.locator('.sn-fb-clear').click();
  const da = Date.now();
  await strato.locator('.sn-fb-send').click();
  await expect.poll(() => app.evaluate(() => globalThis.__rete.payload.length), { timeout: 25_000, intervals: [50] }).toBe(1);
  const ms = Date.now() - da;
  const img = await app.evaluate(() => globalThis.__rete.payload[0].images.map((x) => x.dataUrl));
  return { url: img[0] || null, ms };
}

async function quota(app, page, url, r, c) {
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

const casi = {
  soloVideo: () => '',
  sandboxVuoto: () => `<iframe sandbox style="${STILE}"></iframe>`,
  sandboxVuotoNascosto: () => '<iframe sandbox style="display:none"></iframe>',
  sandboxStessaOrigine: () => `<iframe sandbox="allow-same-origin" style="${STILE}"></iframe>`,
  sandboxStessaOrigineBlank: () => '<iframe sandbox="allow-same-origin" src="about:blank" style="display:none"></iframe>',
  piantato: (s) => `<iframe src="${s.html('<!doctype html><body>annuncio<script>setTimeout(() => { for (;;); }, 1500)</script>', { pubblico: true })}" style="${STILE}"></iframe>`,
  venti: (s) => Array.from({ length: 20 }, () => `<iframe src="${s.html('<!doctype html><body><input placeholder="Cerca" value="pizza">', { pubblico: true })}" style="width:90px;height:40px;border:0"></iframe>`).join(''),
  appeso: (s, porta) => `<iframe src="http://sito-pubblico.test:${porta}/x" style="${STILE}"></iframe>`,
  immagineAppesa: (s, porta) => `<img src="http://sito-pubblico.test:${porta}/x.png">`,
  ombra: (s) => `<div id="o"></div><script>o.attachShadow({mode:'open'}).innerHTML='<iframe src="${s.html(`<!doctype html><body style="margin:0;background:${ROSA_CSS}"><input autocomplete="cc-number" value="4111 1111 1111 1111">`, { pubblico: true })}" style="${STILE}"></iframe>'</script>`,
};
for (const [nome, corpo] of Object.entries(casi)) {
  test(`esplora ${nome}`, async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    const appeso = createServer(() => {});
    await new Promise((r) => appeso.listen(0, '127.0.0.1', r));
    const video = testServer.html(ROSATO, { pubblico: true });
    const page = await apri(app, openTab, testServer, `<iframe id="video" src="${video}" style="${STILE}"></iframe> ${corpo(testServer, appeso.address().port)}`);
    const { url, ms } = await manda(app, page);
    const b = await page.locator('#video').boundingBox();
    const r = url ? `rosa=${await quota(app, page, url, b, ROSA)} grigio=${await quota(app, page, url, b, GRIGIO)}` : 'NESSUNA FOTO';
    console.log(`CASO ${nome.padEnd(26)} ms=${ms} video ${r}`);
    appeso.closeAllConnections(); appeso.close();
  });
}
