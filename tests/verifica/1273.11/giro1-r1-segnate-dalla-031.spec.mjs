// Verifica #1273.11 giro 1, rilievo 1: la 0.3.1 ha chiuso come «senza icona» le voci dei siti che tengono l'icona altrove
// (o arrivate da un portale); all'avvio della versione nuova quelle voci devono riprendere la loro icona.

import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

const NOMI = ['segnata-altrove.test'];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM4YaMBAAL8AS3/gzpXAAAAAElFTkSuQmCC', 'base64');

async function sito() {
  const server = createServer((req, res) => {
    if (req.url === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html><head><title>Home</title><link rel="icon" href="/statico/logo.png"></head><body></body></html>');
      return;
    }
    if (req.url === '/statico/logo.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(PNG); return; }
    res.writeHead(404); res.end('non trovato');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { porta: server.address().port, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }) };
}

test.use({ hostInPiu: NOMI });

test('r1 una voce che la 0.3.1 aveva segnato «senza icona» riprende l’icona dichiarata dal sito al riavvio', async ({ app }) => {
  test.setTimeout(90_000);
  const s = await sito();
  try {
    const { STORAGE_KEYS } = await app.evaluate(() => globalThis.SN_CONST);
    // La forma che la 0.3.1 scriveva dopo il «non c'è» dell'indirizzo solito: favicon vuota e iconaAssente.
    await app.evaluate(async (_e, { chiave, p }) => {
      const r = await chrome.storage.local.get(chiave);
      await chrome.storage.local.set({ [chiave]: [...(r[chiave] || []),
        { id: 'da031', url: `http://segnata-altrove.test:${p}/ricetta`, title: 'Ricetta', favicon: '', iconaAssente: true, savedAt: '2026-12-06T20:00:00.000Z' },
      ] });
    }, { chiave: STORAGE_KEYS.SAVED_PAGES, p: s.porta });
    // Il giro dell'avvio.
    await app.evaluate(() => globalThis.__filoIconeVecchie.crea().completa({ forza: true }));
    const voce = () => app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).find((x) => x.id === 'da031'));
    await expect.poll(async () => (await voce())?.favicon, { timeout: 15_000, message: 'la voce segnata dalla 0.3.1 resta col globo' })
      .toMatch(/^filo:\/\/icone\//);
  } finally {
    await s.close();
  }
});
