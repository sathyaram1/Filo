// Verifica #3421 giro 1: a schermo pieno chiesto dal sito, col menu del tasto destro aperto, il primo Esc chiude il menu
// e il secondo esce, con mouse e tastiera veri del sistema (i clic del protocollo di debug non danno la tastiera alla
// scheda) e coi modi di un lettore video.

import { execFileSync } from 'node:child_process';
import { test, expect } from '../../fixtures/electron.mjs';
import { menuAperto } from '../../helpers/menuContestuale.mjs';
import { disponibili, finestraASchermo } from '../../helpers/gestiVeri.mjs';

const GESTO = `
import ctypes, sys, time
X = ctypes.cdll.LoadLibrary('libX11.so.6'); T = ctypes.cdll.LoadLibrary('libXtst.so.6')
X.XOpenDisplay.restype = ctypes.c_void_p
X.XStringToKeysym.restype = ctypes.c_ulong; X.XStringToKeysym.argtypes = [ctypes.c_char_p]
X.XKeysymToKeycode.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
d = ctypes.c_void_p(X.XOpenDisplay(None))
if sys.argv[1] == 'clic':
    b = int(sys.argv[2])
    T.XTestFakeMotionEvent(d, -1, int(sys.argv[3]), int(sys.argv[4]), 0); X.XFlush(d); time.sleep(0.15)
    T.XTestFakeButtonEvent(d, b, 1, 0); X.XFlush(d); time.sleep(0.05); T.XTestFakeButtonEvent(d, b, 0, 0)
else:
    k = X.XKeysymToKeycode(d, X.XStringToKeysym(sys.argv[2].encode()))
    T.XTestFakeKeyEvent(d, k, 1, 0); X.XFlush(d); time.sleep(0.05); T.XTestFakeKeyEvent(d, k, 0, 0)
X.XFlush(d); time.sleep(0.1)
X.XCloseDisplay(d)
`;
const gesto = (...a) => execFileSync('python3', ['-I', '-c', GESTO, ...a.map(String)], { env: process.env });
const tasto = (nome) => gesto('tasto', nome);
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

// Px dello schermo di un punto della scheda davanti.
async function clicVero(app, loc, bottone = 1, dentro = null) {
  const r = await loc.boundingBox();
  const o = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const t = w._filoTabs.tabs.find((x) => x.id === w._filoTabs.activeId);
    const cb = w.getContentBounds(); const vb = t.view.getBounds();
    return { x: cb.x + vb.x, y: cb.y + vb.y };
  });
  const p = dentro || { x: r.width / 2, y: r.height / 2 };
  gesto('clic', bottone, Math.round(o.x + r.x + p.x), Math.round(o.y + r.y + p.y));
}

const stato = (app) => app.evaluate(({ BrowserWindow }) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return { cf: !!t.contentFullscreen, pageFs: !!t.pageFullscreen };
});
const pieno = async (app) => (await stato(app)).cf;
const nellaPagina = (page) => page.evaluate(() => !!document.fullscreenElement);

const lettore = (ferma) => `<!doctype html><html><head><title>Video</title><script>
  if (${ferma}) window.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  </script></head><body style="margin:0;font:16px sans-serif">
  <div id="player" style="background:#222;color:#fff;width:640px;height:360px">
    <video id="v" style="width:600px;height:260px;background:#000"></video>
    <button id="fs" style="font-size:20px">schermo intero</button></div>
  <script>document.getElementById('fs').addEventListener('click', function () { document.getElementById('player').requestFullscreen(); });</script>
</body></html>`;

async function vaiAPieno(app, dove) {
  await clicVero(app, dove.locator('#fs'));
  await expect.poll(() => pieno(app), { timeout: 8000 }).toBe(true);
  expect((await stato(app)).pageFs, 'lo schermo pieno è della pagina').toBe(true);
  await pausa(700);
}
async function tastoDestroSulVideo(app, dove) {
  await clicVero(app, dove.locator('#v'), 3);
  await expect.poll(() => menuAperto(dove), { timeout: 8000 }).toBe(true);
  await pausa(400);
}
async function escChiudeSoloIlMenu(page, dove, quando) {
  tasto('Escape'); await pausa(1000);
  expect(await menuAperto(dove), `${quando}: il primo Esc chiude il menu`).toBe(false);
  expect(await nellaPagina(page), `${quando}: il video resta a schermo pieno`).toBe(true);
}
async function escEsce(app, page) {
  tasto('Escape');
  await expect.poll(() => pieno(app), { timeout: 4000 }).toBe(false);
  await expect.poll(() => nellaPagina(page), { timeout: 4000 }).toBe(false);
  await pausa(700);
}

for (const ferma of [false, true]) {
  test(`lettore video a schermo pieno, sito che ${ferma ? 'ferma' : 'non tocca'} l'Esc: Esc chiude il menu, il secondo esce, più volte`, async ({ app, openTab, testServer }) => {
    test.skip(!disponibili(), 'serve un display X');
    test.setTimeout(90_000);
    const page = await testServer.openReady(openTab, lettore(ferma));
    await finestraASchermo(app);
    for (const giro of [1, 2]) {
      // All'uscita la finestra delle prove torna fuori schermo.
      await finestraASchermo(app);
      await vaiAPieno(app, page);
      await tastoDestroSulVideo(app, page);
      await escChiudeSoloIlMenu(page, page, `giro ${giro}`);
      // Un secondo menu nella stessa seduta, scorso con le frecce: la tastiera passa allo strato.
      await tastoDestroSulVideo(app, page);
      tasto('Down'); await pausa(400);
      await escChiudeSoloIlMenu(page, page, `giro ${giro}, dopo la freccia`);
      await escEsce(app, page);
    }
  });
}

test('menu chiuso col clic fuori: un Esc solo esce dallo schermo pieno', async ({ app, openTab, testServer }) => {
  test.skip(!disponibili(), 'serve un display X');
  test.setTimeout(90_000);
  const page = await testServer.openReady(openTab, lettore(true));
  await finestraASchermo(app);
  await vaiAPieno(app, page);
  await tastoDestroSulVideo(app, page);
  await clicVero(app, page.locator('#v'), 1, { x: 10, y: 10 });
  await expect.poll(() => menuAperto(page), { timeout: 3000 }).toBe(false);
  await pausa(700);
  expect(await nellaPagina(page)).toBe(true);
  await escEsce(app, page);
});

test('lettore incorporato che prende lui lo schermo pieno: il primo Esc chiude il menu, il secondo esce', async ({ app, openTab, testServer }) => {
  test.skip(!disponibili(), 'serve un display X');
  test.setTimeout(90_000);
  const dentro = testServer.html(lettore(false), { pubblico: true });
  const page = await testServer.openReady(openTab, `<!doctype html><html><body><p id="t">articolo</p><iframe id="f" allowfullscreen allow="fullscreen" src="${dentro}" style="width:700px;height:420px;border:0"></iframe></body></html>`);
  await finestraASchermo(app);
  await expect.poll(() => page.frames().length, { timeout: 8000 }).toBeGreaterThan(1);
  const riquadro = page.frames().find((f) => f !== page.mainFrame());
  await riquadro.waitForSelector('#fs');
  await vaiAPieno(app, riquadro);
  await tastoDestroSulVideo(app, riquadro);
  await escChiudeSoloIlMenu(page, riquadro, 'incorporato');
  await escEsce(app, page);
});
