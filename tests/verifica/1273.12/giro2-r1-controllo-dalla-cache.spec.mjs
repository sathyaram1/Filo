// #1273.12 giro 2, rilievo 1: il sito di controllo ha dato la sua icona con l'intestazione che la fa tenere un giorno (come
// fanno quasi tutti). Dietro la pagina d'accesso di un Wi-Fi quel controllo non deve «rispondere» dalla memoria di Filo:
// altrimenti il guasto della connessione conta come guasto del sito, e tornata la rete il link aspetta ore.

import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

const NOMI = ['controllo-vivo.test', 'link-attesa.test', 'rete-tornata.test', 'accedi.wifi-hotel.test'];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM4YaMBAAL8AS3/gzpXAAAAAElFTkSuQmCC', 'base64');

async function rete(cacheControllo) {
  const stato = { portale: false, richieste: [] };
  const server = createServer((req, res) => {
    const host = String(req.headers.host || '').split(':')[0];
    const porta = server.address().port;
    stato.richieste.push(`${host}${req.url}`);
    if (host === 'accedi.wifi-hotel.test') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><title>Accedi al Wi-Fi</title><body>Accedi</body>');
      return;
    }
    if (stato.portale) { res.writeHead(302, { location: `http://accedi.wifi-hotel.test:${porta}/` }); res.end(); return; }
    if (req.url === '/favicon.ico') {
      res.writeHead(200, { 'content-type': 'image/png', ...(host === 'controllo-vivo.test' ? { 'cache-control': cacheControllo } : {}) });
      res.end(PNG);
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html><head><title>Pagina</title><link rel="icon" href="/favicon.ico"></head><body>ok</body></html>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { stato, porta: server.address().port, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }) };
}

test.use({ hostInPiu: NOMI });

// Con 'no-store' al posto dell'intestazione la stessa prova è verde: il rosso è la memoria, non il portale.
for (const [nome, cache] of [['r1 ', 'public, max-age=86400']]) {
  test(`${nome}il controllo con l’icona tenuta un giorno: dietro il portale il guasto non conta, e tornata la rete il link prende la sua`, async ({ app, openTab }) => {
    test.setTimeout(150_000);
    const s = await rete(cache);
    const p = s.porta;
    try {
      const { STORAGE_KEYS } = await app.evaluate(() => globalThis.SN_CONST);
      const aggiungi = (voci) => app.evaluate(async (_e, { chiave, voci }) => {
        const r = await chrome.storage.local.get(chiave);
        await chrome.storage.local.set({ [chiave]: [...(r[chiave] || []), ...voci] });
      }, { chiave: STORAGE_KEYS.SAVED_PAGES, voci });
      const voce = (id) => app.evaluate(async (_e, i) => (await globalThis.SN_SAVED_PAGES.list()).find((x) => x.id === i), id);

      // A casa, con la rete: un link salvato prende la sua icona dal sito, che la manda con l'intestazione di sempre.
      await aggiungi([{ id: 'controllo', url: `http://controllo-vivo.test:${p}/a`, title: 'Controllo', favicon: '', savedAt: '2026-12-01T10:00:00.000Z' }]);
      await app.evaluate(() => globalThis.__filoIconeVecchie.completa());
      await expect.poll(async () => (await voce('controllo'))?.favicon, { timeout: 15_000 }).toMatch(/^filo:\/\/icone\//);

      // Un quarto d'ora dopo Filo è sul Wi-Fi dell'albergo: il link già rimandato tre volte torna da chiedere.
      s.stato.portale = true;
      await aggiungi([{ id: 'attesa', url: `http://link-attesa.test:${p}/ricetta`, title: 'Ricetta', favicon: '', iconaTentativi: 3, iconaRiprova: Date.now() - 1000, savedAt: '2026-12-02T10:00:00.000Z' }]);
      const prima = s.stato.richieste.filter((r) => r === 'controllo-vivo.test/favicon.ico').length;
      await app.evaluate(() => { globalThis.__giro2 = globalThis.__filoIconeVecchie.crea({ adesso: () => Date.now() + 15 * 60 * 1000 }); return globalThis.__giro2.completa(); });
      const dopo = await voce('attesa');
      console.log(`controllo chiesto alla rete ${s.stato.richieste.filter((r) => r === 'controllo-vivo.test/favicon.ico').length - prima} volte; tentativi ${dopo.iconaTentativi}`);
      expect(dopo.iconaTentativi, 'il guasto della connessione è contato come guasto del sito').toBe(3);

      // Accede al Wi-Fi e apre una pagina con la sua icona.
      s.stato.portale = false;
      await openTab(`http://rete-tornata.test:${p}/`);
      await expect.poll(async () => (await voce('attesa'))?.favicon, { timeout: 20_000, message: 'tornata la rete il link aspetta ancora le sue ore' })
        .toMatch(/^filo:\/\/icone\//);
    } finally {
      await s.close();
    }
  });
}
