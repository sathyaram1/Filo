// Sonda di esplorazione (#3421 giro 1): si cancella prima del verdetto.
import { execFileSync } from 'node:child_process';
import { test, expect } from '../../fixtures/electron.mjs';
import { menuAperto } from '../../helpers/menuContestuale.mjs';
import { finestraASchermo, sulloSchermo } from '../../helpers/gestiVeri.mjs';

const TASTO = `
import ctypes, sys, time
X = ctypes.cdll.LoadLibrary('libX11.so.6'); T = ctypes.cdll.LoadLibrary('libXtst.so.6')
X.XOpenDisplay.restype = ctypes.c_void_p
X.XStringToKeysym.restype = ctypes.c_ulong; X.XStringToKeysym.argtypes = [ctypes.c_char_p]
X.XKeysymToKeycode.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
d = ctypes.c_void_p(X.XOpenDisplay(None))
if sys.argv[1] == 'destro':
    T.XTestFakeMotionEvent(d, -1, int(sys.argv[2]), int(sys.argv[3]), 0); X.XFlush(d); time.sleep(0.1)
    T.XTestFakeButtonEvent(d, 3, 1, 0); X.XFlush(d); time.sleep(0.05); T.XTestFakeButtonEvent(d, 3, 0, 0); X.XFlush(d); time.sleep(0.1)
else:
    k = X.XKeysymToKeycode(d, X.XStringToKeysym(sys.argv[1].encode()))
    T.XTestFakeKeyEvent(d, k, 1, 0); X.XFlush(d); time.sleep(0.05); T.XTestFakeKeyEvent(d, k, 0, 0); X.XFlush(d); time.sleep(0.1)
X.XCloseDisplay(d)
`;
const vero = (...a) => execFileSync('python3', ['-I', '-c', TASTO, ...a.map(String)], { env: process.env });
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const LETTORE = `<!doctype html><html><body style="margin:0">
  <div id="player"><p id="t" style="background:#fff">parola dentro una frase</p><video id="v" style="width:600px;height:260px;background:#000"></video>
    <button id="fs" style="font-size:20px">schermo intero</button></div>
  <script>document.getElementById('fs').addEventListener('click', function () { (window.TUTTO ? document.documentElement : document.getElementById('player')).requestFullscreen(); });</script>
</body></html>`;

for (const [nome, o] of Object.entries({
  'A sintetico, fuori schermo': { key: 'finto', schermo: false },
  'B sintetico, a schermo': { key: 'finto', schermo: true },
  'C vero, a schermo': { key: 'vero', schermo: true },
  'D vero, clic destro vero': { key: 'vero', schermo: true, destro: true },
  'E vero, documento intero': { key: 'vero', schermo: true, tutto: true, sel: '#t' },
  'F vero, attesa lunga dopo il menu': { key: 'vero', schermo: true, attesa: 2500 },
})) {
  test(nome, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, LETTORE.replace('window.TUTTO', o.tutto ? 'true' : 'false'));
    if (o.schermo) await finestraASchermo(app);
    await app.evaluate(({ BrowserWindow, app: a }) => {
      globalThis.__log = [];
      const t0 = Date.now();
      const l = (s) => globalThis.__log.push(`${Date.now() - t0} ${s}`);
      const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      const wc = t.tabs.find((x) => x.id === t.activeId).view.webContents;
      const { webContents } = require('electron');
      for (const w of webContents.getAllWebContents()) w.on('before-input-event', (e, i) => l(`bie ${w.getURL().slice(0, 30)} ${i.type} ${i.key} dp=${e.defaultPrevented}`));
      wc.on('leave-html-full-screen', () => l('leave-html'));
      for (const m of ['nascondi', 'copre']) { const f = t.strato[m].bind(t.strato); t.strato[m] = (...x) => { l(`strato.${m}`); return f(...x); }; }
      const h = t.handleFullscreenEscape.bind(t); t.handleFullscreenEscape = (x) => { const r = h(x); l(`hfe ${r}`); return r; };
    }).catch((e) => console.log(String(e)));
    await page.locator('#fs').click();
    await pausa(1500);
    const sel = o.sel || '#v';
    if (o.destro) { const p = await sulloSchermo(app, page, page, sel); vero('destro', p.x, p.y); } else await page.locator(sel).click({ button: 'right' });
    await expect.poll(() => menuAperto(page), { timeout: 8000 }).toBe(true);
    await pausa(o.attesa || 400);
    const prima = await page.evaluate(() => ({ fs: !!document.fullscreenElement, fuoco: document.hasFocus(), sicuro: isSecureContext }));
    if (o.key === 'vero') vero('Escape');
    else await app.evaluate(({ BrowserWindow }) => {
      const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      const wc = t.tabs.find((x) => x.id === t.activeId).view.webContents;
      wc.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
    });
    await pausa(1200);
    console.log(nome, JSON.stringify(prima), 'menu', await menuAperto(page), 'pieno', await page.evaluate(() => !!document.fullscreenElement), page.url());
    console.log((await app.evaluate(() => globalThis.__log)).join('\n'));
  });
}
