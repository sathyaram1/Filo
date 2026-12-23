// La proposta dell'email col mouse e il fuoco veri del sistema (#1819): premerla toglie per un attimo il fuoco alla
// pagina, che lo ridà al campo. Playwright emula il fuoco su ogni pagina e questo passaggio non lo vede.
import http from 'node:http';
import { test, expect } from '@playwright/test';
import { apriFiloSenzaPlaywright } from './helpers/filoSenzaPlaywright.mjs';
import * as Gesti from './helpers/gestiVeri.mjs';

const EMAIL = 'chi-usa-filo@example.com';
const CAMPO = '<input type="email" id="e" style="position:absolute;left:40px;top:80px;width:300px;height:30px"><input id="altro" style="position:absolute;left:40px;top:300px">';
const attesa = (ms) => new Promise((r) => setTimeout(r, ms));

test.skip(!Gesti.disponibili(), 'servono un display X e XTest (lo schermo virtuale delle prove su Linux)');

let filo; let srv; let porta;
test.beforeEach(async () => {
  srv = http.createServer((q, r) => {
    r.setHeader('content-type', 'text/html');
    r.end(`<!doctype html><body style="margin:0">${q.url === '/riquadro'
      ? `<iframe id="r" src="http://localhost:${porta}/" style="position:absolute;left:0;top:0;width:600px;height:250px;border:0"></iframe><input id="fuori" style="position:absolute;left:40px;top:300px">`
      : CAMPO}</body>`);
  });
  await new Promise((ok) => srv.listen(0, ok));
  porta = srv.address().port;
  filo = await apriFiloSenzaPlaywright({ env: { FILO_HIDE_WINDOW: '', FILO_TEST_VISIBLE: '1' } });
  await filo.evaluate(({ BrowserWindow }, email) => {
    const M = process.getBuiltinModule('module');
    const ga = M._cache[Object.keys(M._cache).find((x) => /auth[\\/]google-auth\.js$/.test(x))].exports;
    ga.isSignedIn = () => true;
    ga.getProfile = () => ({ email, name: 'Chi Usa Filo', picture: '' });
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    w.setPosition(0, 0); w.setOpacity(1); w.show(); w.focus();
    return true;
  }, EMAIL);
});
test.afterEach(async () => { await filo?.chiudi(); srv?.close(); });

async function apri(url) {
  await filo.evaluate(({ BrowserWindow }, u) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.openTab(u); return true; }, url);
  await expect.poll(() => filo.nelFrame(url, 'document.documentElement.dataset.filoReady').catch(() => ''), { timeout: 15_000 }).toBe('1');
  await attesa(500);
}

const punti = () => filo.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
  const tm = w._filoTabs;
  const cb = w.getContentBounds();
  const v = tm.tabs.find((t) => t.id === tm.activeId).view.getBounds();
  const b = tm.propostaEmail.vista ? tm.propostaEmail.vista.getBounds() : { x: 0, y: 0 };
  return { mostrata: !!tm.propostaEmail.mostrata, campo: { x: cb.x + v.x + 200, y: cb.y + v.y + 95 }, voce: { x: cb.x + b.x + 100, y: cb.y + b.y + 20 }, attiva: tm.activeId };
});
const mostrata = async () => (await punti()).mostrata;

async function cliccaIlCampo(url) {
  Gesti.clic((await punti()).campo);
  await expect.poll(mostrata, { timeout: 8000 }).toBe(true);
  expect(await filo.nelFrame(url, 'document.hasFocus()'), 'il documento del campo ha il fuoco vero').toBe(true);
  // Più del tempo in cui un clic basta da solo a dire che il fuoco l'ha dato l'utente.
  await attesa(2500);
}

for (const dove of ['nella pagina', 'in un riquadro di un altro sito']) {
  test(`${dove}, letta con calma, la proposta si sceglie col mouse`, async () => {
    const url = dove === 'nella pagina' ? `http://127.0.0.1:${porta}/` : `http://localhost:${porta}/`;
    await apri(dove === 'nella pagina' ? url : `http://127.0.0.1:${porta}/riquadro`);
    await cliccaIlCampo(url);
    await filo.nelFrame(url, `window.__l=[]; for (const t of ['focus','blur','focusin','focusout']) window.addEventListener(t, (e) => { const n = __l.length; __l.push([t, e.target===window?'win':e.target.id||String(e.target), document.activeElement.id, Math.round(performance.now())]); setTimeout(()=>__l.push(['dopo '+n]),0); }, true); 1`);
    Gesti.clic((await punti()).voce);
    await attesa(1500);
    console.log(JSON.stringify(await filo.nelFrame(url, 'window.__l')));
    await expect.poll(() => filo.nelFrame(url, 'document.getElementById("e").value'), { timeout: 3000 }).toBe(EMAIL);
  });
}

test('letta con calma, il tasto destro apre il menu e «Inserisci l\'email» la scrive', async () => {
  const url = `http://127.0.0.1:${porta}/`;
  await apri(url);
  await cliccaIlCampo(url);
  await filo.evaluate(() => {
    const M = process.getBuiltinModule('module');
    const Menu = M._cache[Object.keys(M._cache).find((x) => /src[\\/]main[\\/]popup-menu\.js$/.test(x))].exports;
    const vero = Menu.showPopupMenu;
    Menu.showPopupMenu = (...a) => { globalThis.__menu = { voci: a[1].map((v) => v.label).filter(Boolean), scegli: a[4] }; return vero(...a); };
  });
  Gesti.clic((await punti()).voce, 80, 3);
  await expect.poll(() => filo.evaluate(() => globalThis.__menu && globalThis.__menu.voci)).toEqual(['Inserisci l\'email', 'Non propormela più']);
  await attesa(1000);
  expect(await mostrata(), 'la proposta resta mentre il menu è aperto').toBe(true);
  await filo.evaluate(() => { globalThis.__menu.scegli('@action:proposta-email:inserisci'); return true; });
  await expect.poll(() => filo.nelFrame(url, 'document.getElementById("e").value'), { timeout: 3000 }).toBe(EMAIL);
});

test('via su un\'altra scheda e ritorno: il campo cliccato ha ancora la proposta', async () => {
  const url = `http://127.0.0.1:${porta}/`;
  await apri(url);
  await cliccaIlCampo(url);
  const { attiva } = await punti();
  await filo.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.openTab('filo://home/home.html'); return true; });
  await expect.poll(mostrata, { timeout: 4000 }).toBe(false);
  await attesa(500);
  await filo.evaluate(({ BrowserWindow }, id) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.activate(id); return true; }, attiva);
  await expect.poll(() => filo.nelFrame(url, 'document.hasFocus() && document.activeElement.id'), { timeout: 4000 }).toBe('e');
  await expect.poll(mostrata, { timeout: 4000 }).toBe(true);
});

test('la pagina che toglie il fuoco al campo cliccato e glielo ridà non sceglie quando far tornare la proposta', async () => {
  const url = `http://127.0.0.1:${porta}/`;
  await apri(url);
  await cliccaIlCampo(url);
  await filo.nelFrame(url, 'document.getElementById("altro").focus(); 1');
  await expect.poll(mostrata, { timeout: 4000 }).toBe(false);
  await filo.nelFrame(url, 'document.getElementById("e").focus(); 1');
  await attesa(1000);
  expect(await filo.nelFrame(url, 'document.hasFocus() && document.activeElement.id')).toBe('e');
  expect(await mostrata()).toBe(false);
});

test('nemmeno la pagina sopra, spostando il fuoco fuori dal riquadro e di nuovo dentro', async () => {
  const sopra = `http://127.0.0.1:${porta}/riquadro`;
  const url = `http://localhost:${porta}/`;
  await apri(sopra);
  await cliccaIlCampo(url);
  await filo.nelFrame(sopra, 'document.getElementById("fuori").focus(); 1');
  await expect.poll(mostrata, { timeout: 4000 }).toBe(false);
  await filo.nelFrame(sopra, 'document.getElementById("r").focus(); 1');
  await attesa(1000);
  expect(await filo.nelFrame(url, 'document.hasFocus() && document.activeElement.id')).toBe('e');
  expect(await mostrata()).toBe(false);
});
