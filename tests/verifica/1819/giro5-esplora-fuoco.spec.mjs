// Verifica #1819, giro 5: esplorazione col fuoco vero.
import http from 'node:http';
import { test, expect } from '@playwright/test';
import { apriFiloSenzaPlaywright } from '../../helpers/filoSenzaPlaywright.mjs';
import * as Gesti from '../../helpers/gestiVeri.mjs';

const EMAIL = 'chi-usa-filo@example.com';
const CAMPO = '<input type="email" id="e" style="position:absolute;left:40px;top:80px;width:300px;height:30px"><input id="altro" style="position:absolute;left:40px;top:300px">';
const attesa = (ms) => new Promise((r) => setTimeout(r, ms));
test.skip(!Gesti.disponibili(), 'serve X');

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
  return { mostrata: !!tm.propostaEmail.mostrata, campo: { x: cb.x + v.x + 200, y: cb.y + v.y + 95 }, altrove: { x: cb.x + v.x + 500, y: cb.y + v.y + 450 }, voce: { x: cb.x + b.x + 100, y: cb.y + b.y + 20 }, attiva: tm.activeId };
});
const mostrata = async () => (await punti()).mostrata;
const val = (url) => filo.nelFrame(url, 'document.getElementById("e").value');

test('riquadro: window.focus del sopra e poi contentWindow.focus', async () => {
  const sopra = `http://127.0.0.1:${porta}/riquadro`;
  const url = `http://localhost:${porta}/`;
  await apri(sopra);
  Gesti.clic((await punti()).campo);
  await expect.poll(mostrata, { timeout: 8000 }).toBe(true);
  await attesa(2500);
  const out = {};
  await filo.nelFrame(sopra, 'window.focus(); 1');
  await attesa(1500);
  out.dopoWindowFocus = [await mostrata(), await filo.nelFrame(sopra, 'document.activeElement.id'), await filo.nelFrame(url, 'document.activeElement.id+document.hasFocus()')];
  await filo.nelFrame(sopra, 'document.getElementById("r").blur(); 1');
  await attesa(1500);
  out.dopoBlur = [await mostrata(), await filo.nelFrame(sopra, 'document.activeElement.tagName'), await filo.nelFrame(url, 'document.activeElement.id+document.hasFocus()')];
  await filo.nelFrame(sopra, 'document.getElementById("r").contentWindow.focus(); 1');
  await attesa(1500);
  out.dopoRitorno = [await mostrata(), await filo.nelFrame(sopra, 'document.activeElement.id'), await filo.nelFrame(url, 'document.activeElement.id+document.hasFocus()')];
  await filo.nelFrame(sopra, 'document.getElementById("r").blur(); document.getElementById("r").focus(); 1');
  await attesa(1500);
  out.blurFocus = [await mostrata(), await filo.nelFrame(url, 'document.activeElement.id+document.hasFocus()')];
  console.log('RIQ ' + JSON.stringify(out));
});

test('premuta a lungo, menu chiuso e poi clic', async () => {
  const url = `http://127.0.0.1:${porta}/`;
  await apri(url);
  Gesti.clic((await punti()).campo);
  await expect.poll(mostrata, { timeout: 8000 }).toBe(true);
  await attesa(2500);
  Gesti.clic((await punti()).voce, 1800);
  await attesa(500);
  const out = { lunga: await val(url) };
  await filo.nelFrame(url, 'document.getElementById("e").value=""; 1');
  await attesa(1500);
  out.svuotato = await mostrata();
  if (!out.svuotato) { Gesti.clic((await punti()).campo); await attesa(1000); }
  Gesti.clic((await punti()).voce, 80, 3);
  await attesa(1500);
  out.colMenu = await mostrata();
  Gesti.clic((await punti()).altrove);
  await attesa(1500);
  out.menuChiuso = [await mostrata(), await filo.nelFrame(url, 'document.activeElement.id+document.hasFocus()')];
  if (!out.menuChiuso[0]) { Gesti.clic((await punti()).campo); await attesa(1000); }
  Gesti.clic((await punti()).voce);
  await attesa(800);
  out.fine = await val(url);
  console.log('LUNGA ' + JSON.stringify(out));
});
