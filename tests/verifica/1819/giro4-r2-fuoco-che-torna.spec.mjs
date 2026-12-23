// Verifica #1819, giro 4 (r2): col puntatore e il fuoco veri del sistema. Playwright emula il fuoco su ogni pagina, e il
// campo non lo perde mai: qui premere la proposta lo toglie davvero alla pagina, che lo riprende un attimo dopo.
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { test, expect } from '@playwright/test';
import { apriFiloSenzaPlaywright } from '../../helpers/filoSenzaPlaywright.mjs';
import * as Gesti from '../../helpers/gestiVeri.mjs';

const EMAIL = 'chi-usa-filo@example.com';
const XTEST = `
import ctypes, sys, time
x11 = ctypes.cdll.LoadLibrary('libX11.so.6'); xt = ctypes.cdll.LoadLibrary('libXtst.so.6')
x11.XOpenDisplay.restype = ctypes.c_void_p
d = ctypes.c_void_p(x11.XOpenDisplay(None))
for s in sys.argv[1].split(';'):
    p = s.strip().split(':')
    if p[0] == 'move': xt.XTestFakeMotionEvent(d, -1, int(float(p[1])), int(float(p[2])), 0)
    elif p[0] == 'wait': time.sleep(int(p[1]) / 1000)
    elif p[0] == 'down': xt.XTestFakeButtonEvent(d, int(p[1]), 1, 0)
    elif p[0] == 'up': xt.XTestFakeButtonEvent(d, int(p[1]), 0, 0)
    x11.XFlush(d)
x11.XCloseDisplay(d)
`;
const premi = (p, tasto = 1) => execFileSync('python3', ['-I', '-c', XTEST,
  `move:${p.x - 3}:${p.y};wait:100;move:${p.x}:${p.y};wait:100;down:${tasto};wait:80;up:${tasto};wait:200`], { env: process.env });
const attesa = (ms) => new Promise((r) => setTimeout(r, ms));

test.describe('col puntatore e il fuoco veri', () => {
  test.skip(!Gesti.disponibili(), 'servono un display X e XTest (lo schermo virtuale delle prove su Linux)');
  let filo; let srv; let url;

  test.beforeEach(async () => {
    srv = http.createServer((q, r) => {
      r.setHeader('content-type', 'text/html');
      r.end('<!doctype html><body style="margin:0"><input type="email" id="e" style="position:absolute;left:40px;top:80px;width:300px;height:30px"></body>');
    });
    await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
    url = `http://127.0.0.1:${srv.address().port}/`;
    filo = await apriFiloSenzaPlaywright({ env: { FILO_HIDE_WINDOW: '', FILO_TEST_VISIBLE: '1' } });
    await filo.evaluate(({ BrowserWindow }, a) => {
      const M = process.getBuiltinModule('module');
      const ga = M._cache[Object.keys(M._cache).find((x) => /auth[\\/]google-auth\.js$/.test(x))].exports;
      ga.isSignedIn = () => true;
      ga.getProfile = () => ({ email: a.email, name: 'Chi Usa Filo', picture: '' });
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      w.setPosition(0, 0); w.setOpacity(1); w.show(); w.focus();
      w._filoTabs.openTab(a.url);
      return true;
    }, { email: EMAIL, url });
    await expect.poll(() => filo.nelFrame(url, 'document.documentElement.dataset.filoReady').catch(() => ''), { timeout: 15_000 }).toBe('1');
    await attesa(500);
  });
  test.afterEach(async () => { await filo?.chiudi(); srv?.close(); });

  const punti = () => filo.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const tm = w._filoTabs;
    const cb = w.getContentBounds();
    const v = tm.tabs.find((t) => t.id === tm.activeId).view.getBounds();
    const p = tm.propostaEmail;
    const b = p.vista ? p.vista.getBounds() : { x: 0, y: 0 };
    return { mostrata: !!p.mostrata, campo: { x: cb.x + v.x + 200, y: cb.y + v.y + 95 }, voce: { x: cb.x + b.x + 100, y: cb.y + b.y + 20 }, attiva: tm.activeId };
  });
  const mostrata = async () => (await punti()).mostrata;
  const valore = () => filo.nelFrame(url, 'document.getElementById("e").value');

  async function cliccaIlCampo() {
    premi((await punti()).campo);
    await expect.poll(mostrata, { timeout: 8000 }).toBe(true);
    expect(await filo.nelFrame(url, 'document.hasFocus()'), 'la scheda ha il fuoco vero').toBe(true);
  }

  for (const ms of [700, 3000]) {
    test(`r2 clic nel campo, ${ms} ms, clic sulla proposta: il campo è riempito`, async () => {
      await cliccaIlCampo();
      await attesa(ms);
      premi((await punti()).voce);
      await expect.poll(valore, { timeout: 3000 }).toBe(EMAIL);
    });
  }

  test('r2 clic nel campo, tre secondi, tasto destro sulla proposta: il menu si apre', async () => {
    await cliccaIlCampo();
    await attesa(3000);
    await filo.evaluate(() => {
      const M = process.getBuiltinModule('module');
      const Menu = M._cache[Object.keys(M._cache).find((x) => /src[\\/]main[\\/]popup-menu\.js$/.test(x))].exports;
      globalThis.__menuAperti = [];
      const vero = Menu.showPopupMenu;
      Menu.showPopupMenu = (...a) => { globalThis.__menuAperti.push(a[1].map((v) => v.label).filter(Boolean)); return vero(...a); };
    });
    premi((await punti()).voce, 3);
    await attesa(500);
    expect(await filo.evaluate(() => globalThis.__menuAperti)).toEqual([['Inserisci l\'email', 'Non propormela più']]);
    await attesa(500);
    expect(await mostrata(), 'la proposta resta mentre il menu è aperto').toBe(true);
  });

  test('r2 via su un\'altra scheda e ritorno: il campo già cliccato ha ancora la proposta', async () => {
    await cliccaIlCampo();
    const { attiva } = await punti();
    await attesa(2000);
    await filo.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.openTab('filo://home/home.html'); return true; });
    await expect.poll(mostrata, { timeout: 4000 }).toBe(false);
    await attesa(500);
    await filo.evaluate(({ BrowserWindow }, id) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.activate(id); return true; }, attiva);
    await expect.poll(() => filo.nelFrame(url, 'document.hasFocus() && document.activeElement.id'), { timeout: 4000 }).toBe('e');
    await expect.poll(mostrata, { timeout: 4000 }).toBe(true);
  });
});
