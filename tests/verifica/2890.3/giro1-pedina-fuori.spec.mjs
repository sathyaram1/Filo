// Verifica #2890.3, giro 1: la pedina tolta mentre la trascini e lasciata fuori dalla finestra, sulla pagina stessa
// e in un riquadro di un altro sito (processo a parte, come i giochi veri); poi una foto da un altro programma.
import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { neiRiquadri } from '../../helpers/riquadri.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

function foto() {
  const p = join(cartellaInCasa('filo-verifica-2890-'), 'foto 1.png');
  writeFileSync(p, PNG);
  return p;
}

const statoAiuto = (app, page) => neiRiquadri(app, page, () => ({
  aperto: !!globalThis.SN_SIDEBAR?.isOpen?.(),
  allegati: globalThis.__filoSidebarTest?.allegati?.() || [],
}));

async function trascina(page, sel, { x, y, files, primaDellUltima }) {
  const s = await page.context().newCDPSession(page);
  await s.send('Input.setInterceptDrags', { enabled: true });
  const r = await sel.boundingBox();
  const px = r.x + r.width / 2;
  const py = r.y + r.height / 2;
  const preso = new Promise((ok) => s.once('Input.dragIntercepted', (e) => ok(e.data)));
  await s.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: px, y: py, button: 'left', buttons: 1, clickCount: 1 });
  await s.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px + 30, y: py + 30, button: 'left', buttons: 1 });
  const data = { ...(await preso), files };
  const fasi = ['dragEnter', 'dragOver', 'dragCancel'];
  for (const [i, type] of fasi.entries()) {
    if (i === fasi.length - 1) await primaDellUltima();
    await s.send('Input.dispatchDragEvent', { type, x, y, data });
  }
  await s.send('Input.setInterceptDrags', { enabled: false }).catch(() => {});
  await s.detach().catch(() => {});
}

async function daUnAltroProgramma(app, page, url, file, { x, y }) {
  const s = await page.context().newCDPSession(page);
  const data = { items: [{ mimeType: 'text/uri-list', data: url }, { mimeType: 'text/html', data: `<img src="${url}">` }], files: [file], dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x, y, data });
  await s.detach().catch(() => {});
  await expect.poll(() => statoAiuto(app, page), { timeout: 8_000 }).toMatchObject({ aperto: true, allegati: [{ nome: 'foto 1.png' }] });
}

test('pedina sulla pagina, tolta col suo contenitore e lasciata fuori: la foto da un altro programma va all’Aiuto', async ({ app, openTab, testServer }) => {
  const url = testServer.asset(PNG, 'image/png');
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"><title>Gioco</title></head>
    <body style="margin:0;height:100vh"><div id="casella"><img id="pedina" src="${url}" style="position:absolute;left:40px;top:40px;width:48px;height:48px"></div>
    <script>document.getElementById('pedina').addEventListener('dragstart', () => setTimeout(() => document.getElementById('casella').remove(), 0));</script></body></html>`);
  const file = foto();
  await trascina(page, page.locator('#pedina'), { x: 300, y: 300, files: [file], primaDellUltima: () => expect.poll(() => page.evaluate(() => !document.getElementById('casella'))).toBe(true) });
  await page.waitForTimeout(500);
  expect(await statoAiuto(app, page)).toMatchObject({ aperto: false, allegati: [] });
  await daUnAltroProgramma(app, page, url, file, { x: 300, y: 300 });
});

const MOSSE = {
  sparisce: 'setTimeout(() => e.target.remove(), 0);',
  ricarica: 'setTimeout(() => location.reload(), 0);',
  cambia: 'setTimeout(() => { location.href = "about:blank"; }, 0);',
  chiude: 'parent.postMessage("chiudi", "*");',
};

for (const [mossa, codice] of Object.entries(MOSSE)) {
  test(`riquadro di un altro sito, il gioco ${mossa} e la pedina finisce fuori: la foto da un altro programma va all’Aiuto, sulla pagina e sul riquadro`, async ({ app, openTab, testServer }) => {
    const url = testServer.asset(PNG, 'image/png');
    const dentro = testServer.html(`<!doctype html><html><body style="margin:0;height:100vh">
      <img id="pedina" src="${url}" style="position:absolute;left:20px;top:20px;width:48px;height:48px">
      <script>document.getElementById('pedina').addEventListener('dragstart', (e) => { ${codice} });</script></body></html>`, { pubblico: true });
    const page = await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"><title>Gioco</title></head>
      <body style="margin:0;height:100vh"><iframe src="${dentro}" style="position:fixed;left:300px;top:0;width:400px;height:400px;border:0"></iframe>
      <script>addEventListener('message', (e) => { if (e.data === 'chiudi') document.querySelector('iframe').remove(); });</script></body></html>`);
    await expect.poll(() => page.frames().some((f) => f.url() === dentro)).toBe(true);
    const fr = page.frames().find((f) => f.url() === dentro);
    await fr.waitForLoadState('domcontentloaded');
    await fr.evaluate(() => { window.primaDelGesto = true; });
    const fatta = {
      sparisce: () => fr.evaluate(() => !document.getElementById('pedina')),
      ricarica: () => page.frames().find((f) => f.url() === dentro)?.evaluate(() => window.primaDelGesto !== true && document.readyState === 'complete').catch(() => false) ?? false,
      cambia: () => page.frames().some((f) => f !== page.mainFrame() && f.url() === 'about:blank'),
      chiude: () => page.evaluate(() => !document.querySelector('iframe')),
    }[mossa];
    const file = foto();
    // DevTools dà la fine del gesto al processo sotto il punto, non a quello da cui è partito (il sistema sì): per un
    // riquadro di un altro sito la fine si fa sopra il riquadro, se no non arriva a nessuno.
    const fine = mossa === 'sparisce' ? { x: 500, y: 200 } : { x: 150, y: 250 };
    await trascina(page, page.frameLocator('iframe').locator('#pedina'), { ...fine, files: [file], primaDellUltima: () => expect.poll(fatta).toBe(true) });
    await page.waitForTimeout(500);
    expect(await statoAiuto(app, page)).toMatchObject({ aperto: false, allegati: [] });
    await daUnAltroProgramma(app, page, url, file, { x: 150, y: 250 });
    if (mossa === 'sparisce') {
      // Lo stesso, lasciata sul riquadro da cui la pedina era partita.
      await neiRiquadri(app, page, () => globalThis.__filoSidebarTest?.svuota?.());
      const prima = (await statoAiuto(app, page)).allegati.length;
      const s = await page.context().newCDPSession(page);
      const data = { items: [{ mimeType: 'text/uri-list', data: url }], files: [file], dragOperationsMask: 1 };
      for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x: 500, y: 200, data });
      await s.detach().catch(() => {});
      await expect.poll(async () => (await statoAiuto(app, page)).allegati.length, { timeout: 8_000 }).toBeGreaterThan(prima);
    }
  });
}
