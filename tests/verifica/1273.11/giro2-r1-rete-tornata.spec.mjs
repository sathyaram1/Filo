// Verifica #1273.11 giro 2, rilievo 1: Filo appena aperto su un Wi-Fi che non porta fuori non ha ancora visto la rete, e i
// tentativi falliti contano come guasti del sito; quando la connessione torna l'icona aspetta ore invece di arrivare.

import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

const NOMI = ['controllo-vivo.test', 'link-attesa.test', 'rete-tornata.test', 'accedi.wifi-hotel.test'];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM4YaMBAAL8AS3/gzpXAAAAAElFTkSuQmCC', 'base64');

async function rete() {
  const stato = { portale: true };
  const server = createServer((req, res) => {
    const host = String(req.headers.host || '').split(':')[0];
    const porta = server.address().port;
    if (host === 'accedi.wifi-hotel.test') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><title>Accedi al Wi-Fi</title><body>Accedi</body>');
      return;
    }
    // Il Wi-Fi dell'albergo: ogni richiesta finisce sulla pagina d'accesso.
    if (stato.portale) { res.writeHead(302, { location: `http://accedi.wifi-hotel.test:${porta}/` }); res.end(); return; }
    if (req.url === '/favicon.ico') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(PNG); return; }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html><head><title>Pagina</title><link rel="icon" href="/favicon.ico"></head><body>ok</body></html>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { stato, porta: server.address().port, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }) };
}

test.use({ hostInPiu: NOMI });

test('r1 aperto su un Wi-Fi che non porta fuori: quando la connessione torna, l’icona in attesa arriva senza aspettare ore', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const s = await rete();
  const p = s.porta;
  try {
    const { STORAGE_KEYS } = await app.evaluate(() => globalThis.SN_CONST);
    const aggiungi = (voci) => app.evaluate(async (_e, { chiave, voci }) => {
      const r = await chrome.storage.local.get(chiave);
      await chrome.storage.local.set({ [chiave]: [...(r[chiave] || []), ...voci] });
    }, { chiave: STORAGE_KEYS.SAVED_PAGES, voci });
    const voce = (id) => app.evaluate(async (_e, i) => (await globalThis.SN_SAVED_PAGES.list()).find((x) => x.id === i), id);

    // Un sito che ha già dato l'icona (il controllo della connessione): la sua copia nasce senza rete.
    await aggiungi([{ id: 'controllo', url: `http://controllo-vivo.test:${p}/a`, title: 'Controllo', favicon: `data:image/png;base64,${PNG.toString('base64')}`, savedAt: '2026-12-01T10:00:00.000Z' }]);
    await app.evaluate(() => globalThis.__filoIconeVecchie.completa());
    await expect.poll(async () => (await voce('controllo'))?.favicon, { timeout: 15_000 }).toMatch(/^filo:\/\/icone\//);

    // Un link salvato già rimandato tre volte da un guasto, ora da richiedere: Filo è appena stato aperto sul Wi-Fi dell'albergo.
    const ora = Date.now();
    await aggiungi([{ id: 'attesa', url: `http://link-attesa.test:${p}/ricetta`, title: 'Ricetta', favicon: '', iconaTentativi: 3, iconaRiprova: ora - 1000, savedAt: '2026-12-02T10:00:00.000Z' }]);
    await app.evaluate(() => globalThis.__filoIconeVecchie.completa());
    const dopoGuasto = await voce('attesa');
    expect(dopoGuasto.favicon).toBe('');

    // L'utente accede al Wi-Fi: la rete c'è, una scheda prende la sua icona.
    s.stato.portale = false;
    await openTab(`http://rete-tornata.test:${p}/`);
    // Il giro che parte dieci minuti dopo deve trovare la voce da chiedere.
    await app.evaluate(() => globalThis.__filoIconeVecchie.crea({ adesso: () => Date.now() + 11 * 60 * 1000 }).completa());
    const v = await voce('attesa');
    expect(v.favicon, `dopo il guasto della connessione la voce aspetta fino a ${v.iconaRiprova ? new Date(v.iconaRiprova).toISOString() : '-'} (tentativi ${v.iconaTentativi})`)
      .toMatch(/^filo:\/\/icone\//);
  } finally {
    await s.close();
  }
});
