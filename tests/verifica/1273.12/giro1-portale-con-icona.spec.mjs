// #1273.12 giro 1, porta ri-provata: la pagina d'accesso del Wi-Fi ha la sua icona. Aprirla prima di accedere non deve
// spendere il riprovo delle voci rimandate: tornata la rete davvero, il link salvato prende la sua icona.

import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

const NOMI = ['controllo-vivo.test', 'link-attesa.test', 'rete-tornata.test', 'accedi.wifi-hotel.test'];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM4YaMBAAL8AS3/gzpXAAAAAElFTkSuQmCC', 'base64');

async function rete() {
  const stato = { portale: true, richieste: [] };
  const server = createServer((req, res) => {
    const host = String(req.headers.host || '').split(':')[0];
    const porta = server.address().port;
    stato.richieste.push(`${host}${req.url}`);
    if (host === 'accedi.wifi-hotel.test') {
      if (req.url === '/favicon.ico') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(PNG); return; }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html><head><title>Accedi al Wi-Fi</title><link rel="icon" href="/favicon.ico"></head><body>Accedi</body></html>');
      return;
    }
    if (stato.portale) { res.writeHead(302, { location: `http://accedi.wifi-hotel.test:${porta}/` }); res.end(); return; }
    if (req.url === '/favicon.ico') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(PNG); return; }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html><head><title>Pagina</title><link rel="icon" href="/favicon.ico"></head><body>ok</body></html>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { stato, porta: server.address().port, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }) };
}

test.use({ hostInPiu: NOMI });

test('la pagina d’accesso del Wi-Fi con la sua icona non spende il riprovo: dopo l’accesso il link rimandato prende la sua', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const s = await rete();
  const p = s.porta;
  try {
    const { STORAGE_KEYS } = await app.evaluate(() => globalThis.SN_CONST);
    const aggiungi = (voci) => app.evaluate(async (_e, { chiave, voci }) => {
      const r = await chrome.storage.local.get(chiave);
      await chrome.storage.local.set({ [chiave]: [...(r[chiave] || []), ...voci] });
    }, { chiave: STORAGE_KEYS.SAVED_PAGES, voci });
    const voce = (id) => app.evaluate(async (_e, i) => (await globalThis.SN_SAVED_PAGES.list()).find((x) => x.id === i), id);
    const iconaScheda = (re) => app.evaluate(({ BrowserWindow }, src) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)
      ._filoTabs.tabs.some((t) => new RegExp(src).test(t.url) && !!t.favicon), re);

    await aggiungi([{ id: 'controllo', url: `http://controllo-vivo.test:${p}/a`, title: 'Controllo', favicon: `data:image/png;base64,${PNG.toString('base64')}`, savedAt: '2026-12-01T10:00:00.000Z' }]);
    await app.evaluate(() => globalThis.__filoIconeVecchie.completa());
    await expect.poll(async () => (await voce('controllo'))?.favicon, { timeout: 15_000 }).toMatch(/^filo:\/\/icone\//);

    await aggiungi([{ id: 'attesa', url: `http://link-attesa.test:${p}/ricetta`, title: 'Ricetta', favicon: '', iconaTentativi: 3, iconaRiprova: Date.now() - 1000, savedAt: '2026-12-02T10:00:00.000Z' }]);
    await app.evaluate(() => globalThis.__filoIconeVecchie.completa());
    expect((await voce('attesa')).iconaRiprova - Date.now()).toBeGreaterThan(10 * 60 * 60 * 1000);

    await openTab(`http://accedi.wifi-hotel.test:${p}/`);
    await expect.poll(() => iconaScheda('accedi\\.wifi-hotel\\.test'), { timeout: 15_000 }).toBe(true);
    await app.evaluate(() => globalThis.__filoIconeVecchie.completa());
    expect((await voce('attesa')).favicon).toBe('');

    s.stato.portale = false;
    await openTab(`http://rete-tornata.test:${p}/dopo`);
    await expect.poll(() => iconaScheda('rete-tornata\\.test:\\d+/dopo'), { timeout: 15_000 }).toBe(true);
    await expect.poll(async () => (await voce('attesa'))?.favicon, { timeout: 20_000, message: 'dopo l’accesso il link aspetta ancora le sue ore' })
      .toMatch(/^filo:\/\/icone\//);
  } finally {
    await s.close();
  }
});
