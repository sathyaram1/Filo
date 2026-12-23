// Verifica #3421 giro 1: a schermo pieno chiesto dal sito, col menu del tasto destro aperto, il primo Esc chiude il menu
// e il secondo esce, anche col tasto vero del sistema e coi modi di un lettore video; la chiave wifi in coreano è coperta.

import { execFileSync } from 'node:child_process';
import { test, expect } from '../../fixtures/electron.mjs';
import { menuAperto, menuDi } from '../../helpers/menuContestuale.mjs';
import { disponibili, finestraASchermo } from '../../helpers/gestiVeri.mjs';

const TASTO = `
import ctypes, sys, time
X = ctypes.cdll.LoadLibrary('libX11.so.6'); T = ctypes.cdll.LoadLibrary('libXtst.so.6')
X.XOpenDisplay.restype = ctypes.c_void_p
X.XStringToKeysym.restype = ctypes.c_ulong; X.XStringToKeysym.argtypes = [ctypes.c_char_p]
X.XKeysymToKeycode.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
d = ctypes.c_void_p(X.XOpenDisplay(None))
k = X.XKeysymToKeycode(d, X.XStringToKeysym(sys.argv[1].encode()))
T.XTestFakeKeyEvent(d, k, 1, 0); X.XFlush(d); time.sleep(0.05); T.XTestFakeKeyEvent(d, k, 0, 0); X.XFlush(d); time.sleep(0.1)
X.XCloseDisplay(d)
`;
const tastoVero = (nome) => execFileSync('python3', ['-I', '-c', TASTO, nome], { env: process.env });
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

const stato = (app) => app.evaluate(({ BrowserWindow }) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return { cf: !!t.contentFullscreen, pageFs: !!t.pageFullscreen };
});
const pieno = async (app) => (await stato(app)).cf;
const nellaPagina = (page) => page.evaluate(() => !!document.fullscreenElement);

const LETTORE = `<!doctype html><html><head><title>Video</title></head><body style="margin:0;font:16px sans-serif">
  <div id="player" style="background:#222;color:#fff;width:640px;height:360px">
    <video id="v" style="width:600px;height:260px;background:#000"></video>
    <button id="fs" style="font-size:20px">schermo intero</button></div>
  <script>document.getElementById('fs').addEventListener('click', function () { document.getElementById('player').requestFullscreen(); });</script>
</body></html>`;

async function vaiAPieno(app, page) {
  await page.locator('#fs').click();
  await expect.poll(() => pieno(app), { timeout: 8000 }).toBe(true);
  expect((await stato(app)).pageFs).toBe(true);
  await pausa(500);
}
async function tastoDestroSulVideo(page) {
  await page.locator('#v').click({ button: 'right' });
  await expect.poll(() => menuAperto(page), { timeout: 8000 }).toBe(true);
  await pausa(300);
}

test('lettore video a schermo pieno, Esc vero: chiude il menu e il video resta; il secondo esce, più volte di fila', async ({ app, openTab, testServer }) => {
  test.skip(!disponibili(), 'serve un display X');
  test.setTimeout(90_000);
  const page = await testServer.openReady(openTab, LETTORE);
  await finestraASchermo(app);
  for (const giro of [1, 2]) {
    await vaiAPieno(app, page);
    await tastoDestroSulVideo(page);
    tastoVero('Escape'); await pausa(1000);
    expect(await menuAperto(page), `giro ${giro}: il primo Esc chiude il menu`).toBe(false);
    expect(await nellaPagina(page), `giro ${giro}: il video resta a schermo pieno`).toBe(true);
    expect(await pieno(app)).toBe(true);
    // Un secondo menu nella stessa seduta a schermo pieno, scorso con le frecce: la tastiera è dello strato.
    await tastoDestroSulVideo(page);
    tastoVero('Down'); await pausa(400);
    tastoVero('Escape'); await pausa(1000);
    expect(await menuAperto(page), `giro ${giro}: Esc dopo la freccia chiude il menu`).toBe(false);
    expect(await nellaPagina(page), `giro ${giro}: dopo la freccia il video resta`).toBe(true);
    tastoVero('Escape');
    await expect.poll(() => pieno(app), { timeout: 4000 }).toBe(false);
    await expect.poll(() => nellaPagina(page), { timeout: 4000 }).toBe(false);
    await pausa(600);
  }
});

test('menu chiuso col clic fuori o con una voce: un Esc solo esce dallo schermo pieno', async ({ app, openTab, testServer }) => {
  test.skip(!disponibili(), 'serve un display X');
  test.setTimeout(90_000);
  const page = await testServer.openReady(openTab, LETTORE);
  await finestraASchermo(app);
  await vaiAPieno(app, page);
  await tastoDestroSulVideo(page);
  await menuDi(page).mouse.click(620, 340);
  await expect.poll(() => menuAperto(page), { timeout: 3000 }).toBe(false);
  await pausa(500);
  expect(await nellaPagina(page)).toBe(true);
  tastoVero('Escape');
  await expect.poll(() => pieno(app), { timeout: 4000 }).toBe(false);
  await expect.poll(() => nellaPagina(page), { timeout: 4000 }).toBe(false);
});

test('lettore incorporato che prende lui lo schermo pieno: il primo Esc chiude il menu, il secondo esce', async ({ app, openTab, testServer }) => {
  test.skip(!disponibili(), 'serve un display X');
  test.setTimeout(90_000);
  const dentro = testServer.html(LETTORE, { pubblico: true });
  const page = await testServer.openReady(openTab, `<!doctype html><html><body><p id="t">articolo</p><iframe id="f" allowfullscreen allow="fullscreen" src="${dentro}" style="width:700px;height:420px;border:0"></iframe></body></html>`);
  await finestraASchermo(app);
  await expect.poll(() => page.frames().length, { timeout: 8000 }).toBeGreaterThan(1);
  const riquadro = page.frames().find((f) => f !== page.mainFrame());
  await riquadro.waitForSelector('#fs');
  await riquadro.locator('#fs').click();
  await expect.poll(() => pieno(app), { timeout: 8000 }).toBe(true);
  await pausa(500);
  await riquadro.locator('#v').click({ button: 'right' });
  await expect.poll(() => menuAperto(riquadro), { timeout: 8000 }).toBe(true);
  await pausa(300);
  tastoVero('Escape'); await pausa(1000);
  expect(await menuAperto(riquadro), 'il primo Esc chiude il menu').toBe(false);
  expect(await nellaPagina(page), 'il video resta a schermo pieno').toBe(true);
  tastoVero('Escape');
  await expect.poll(() => pieno(app), { timeout: 4000 }).toBe(false);
  await expect.poll(() => nellaPagina(page), { timeout: 4000 }).toBe(false);
});
