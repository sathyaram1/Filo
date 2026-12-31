// Un sito finto e la porta delle azioni, per le prove del giro su #3783.
import { expect } from '../../fixtures/electron.mjs';
import http from 'node:http';

export async function sito(pagine) {
  const ricevuti = [];
  const s = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (d) => { corpo += d; });
    req.on('end', () => {
      if (req.method !== 'GET') ricevuti.push(corpo);
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.end(`<!doctype html><meta charset="utf-8">${pagine[req.url.split('?')[0]] || '<title>ok</title>'}`);
    });
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return { base: `http://127.0.0.1:${s.address().port}`, ricevuti, chiudi: () => s.close() };
}

export const esegui = (app, a, ctx = {}) => app.evaluate((_e, [x, c]) => globalThis.SN_EXECUTE_FILO_ACTION(x, c), [a, ctx]);

export async function aperta(app, url) {
  await app.evaluate((_e, u) => {
    const { BrowserWindow } = process.mainModule.require('electron');
    BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u, { activate: false });
  }, url);
  await expect.poll(async () => (await esegui(app, { type: 'ELEMENTI_PAGINA', url })).output?.testo || '', { timeout: 15_000 }).not.toBe('');
}

export const nellaScheda = (app, pezzo, code) => app.evaluate(({ BrowserWindow }, [p, c]) => {
  for (const w of BrowserWindow.getAllWindows()) {
    const t = (w._filoTabs?.tabs || []).find((x) => { try { return x.view.webContents.getURL().includes(p); } catch (_) { return false; } });
    if (t) return t.view.webContents.executeJavaScript(c);
  }
  return null;
}, [pezzo, code]);

export const chiamata = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });
export const MANDA = '<script>document.getElementById("b").addEventListener("click", () => fetch("/premuto", { method: "POST", body: document.getElementById("b").textContent }));</script>';
