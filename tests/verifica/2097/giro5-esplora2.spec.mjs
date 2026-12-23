// Verifica #2097, giro 5: esplorazione col puntatore vero.
import { test } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { clic, finestraASchermo } from '../../helpers/gestiVeri.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots', 'g5');
const foto = (nome) => { try { execFileSync('scrot', ['-o', join(SHOTS, nome + '.png')]); } catch (e) { console.log('scrot', e.message); } };
const MUOVI = `
import ctypes,sys,time
X=ctypes.cdll.LoadLibrary('libX11.so.6');T=ctypes.cdll.LoadLibrary('libXtst.so.6')
X.XOpenDisplay.restype=ctypes.c_void_p
d=ctypes.c_void_p(X.XOpenDisplay(None))
v=list(map(int,sys.argv[1:]))
for x,y in zip(v[0::2],v[1::2]):
    T.XTestFakeMotionEvent(d,-1,x,y,0);X.XFlush(d);time.sleep(0.03)
X.XCloseDisplay(d)`;
const muovi = (...p) => execFileSync('python3', ['-I', '-c', MUOVI, ...p.map((n) => String(Math.round(n)))]);
const pagina = (t) => `<!doctype html><title>${t}</title><body style="height:1400px"><h1>${t}</h1>`;
const stato = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
  const tm = w._filoTabs;
  const f = tm.filaSchermoIntero;
  return { n: tm.tabs.length, fs: !!tm.contentFullscreen, vis: tm.schedeInAlto.visibili, fila: !!(f && f.mostrata()), cb: w.getContentBounds() };
});
const fumetti = (app) => app.evaluate(async ({ BrowserWindow }) => {
  const out = [];
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed() && w.isVisible() && !w._filoTabs) out.push([w.getBounds(), (await w.webContents.executeJavaScript('document.body.innerText')).slice(0, 80)]);
  return out;
});

test('puntatore vero', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150000);
  await finestraASchermo(app);
  for (let i = 0; i < 3; i++) await testServer.openReady(openTab, pagina('Pagina numero ' + i));
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.setContentFullscreen(true); });
  await shell.waitForTimeout(1200);
  const { cb } = await stato(app);
  console.log(JSON.stringify(cb));
  const scendi = async () => { muovi(cb.x + 500, cb.y + 300, cb.x + 500, cb.y + 100, cb.x + 500, cb.y + 1, cb.x + 501, cb.y); await shell.waitForTimeout(700); };
  await scendi();
  console.log('scesa', JSON.stringify(await stato(app)));
  const fila = app.windows().find((w) => { try { return w.url().includes('fila-schermo-intero.html'); } catch { return false; } });
  const centro = async (sel) => { const b = await fila.locator(sel).boundingBox(); return { x: Math.round(cb.x + b.x + b.width / 2), y: Math.round(cb.y + b.y + b.height / 2) }; };
  for (let i = 0; i < 5; i++) { clic(await centro('#nuova')); await fila.waitForTimeout(250); console.log('+', i, JSON.stringify(await stato(app))); }
  await fila.waitForTimeout(2500);
  console.log('fermo 2,5s', JSON.stringify(await stato(app)));
  foto('20-vero-piu');
  const e = await centro('#esci');
  muovi(e.x - 60, e.y, e.x - 10, e.y, e.x, e.y); await fila.waitForTimeout(900);
  console.log('fumetto esci', JSON.stringify(await fumetti(app)));
  foto('21-vero-esci');
  for (let i = 0; i < 12 && (await stato(app)).n > 1; i++) { clic(await centro('.tab.active .close')); await fila.waitForTimeout(250); console.log('x', i, JSON.stringify(await stato(app))); }
  await fila.waitForTimeout(1500);
  console.log('una', JSON.stringify(await stato(app)));
  clic(await centro('#esci')); await shell.waitForTimeout(1200);
  console.log('uscito', JSON.stringify(await stato(app)));
  foto('22-vero-uscito');
});
