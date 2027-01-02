// Un sito finto che conta cosa riceve, e le azioni di Filo lanciate dal main.
import { expect } from '../../fixtures/electron.mjs';
import http from 'node:http';

export async function sito(pagine) {
  const ricevuti = [];
  const server = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      const via = req.url.split('?')[0];
      if (!pagine[via]) ricevuti.push(`${req.method} ${req.url}`);
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.end(`<!doctype html><meta charset="utf-8">${pagine[via] || '<title>Fatto</title><p>Fatto</p>'}`);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { base: `http://127.0.0.1:${server.address().port}`, ricevuti: () => ricevuti.filter((r) => !/favicon/.test(r)), chiudi: () => server.close() };
}
export const esegui = (app, a, ctx = {}) => app.evaluate((_e, [x, c]) => globalThis.SN_EXECUTE_FILO_ACTION(x, c), [a, ctx]);
export const aperta = async (app, url) => {
  await app.evaluate((_e, u) => {
    const { BrowserWindow } = process.mainModule.require('electron');
    BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u, { activate: false });
  }, url);
  await expect.poll(async () => (await esegui(app, { type: 'ELEMENTI_PAGINA', url })).output?.testo || '', { timeout: 15_000 }).not.toBe('');
};
export const tetto = (app, n) => app.evaluate((_e, t) => globalThis.SN_STORAGE.updateSettings({ acquistiPagina: { tettoPerAcquisto: t } }), n);
