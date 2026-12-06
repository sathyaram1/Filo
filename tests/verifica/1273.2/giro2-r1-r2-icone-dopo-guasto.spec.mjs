// #1273.2 giro 2 — r1: dopo un guasto passeggero l'icona si richiede all'indirizzo di riserva del sito, non a quello che la
// pagina dichiarava: un sito che la tiene altrove risponde «non c'è» e la voce resta col globo. r2: un'uscita della propria
// connessione allunga l'attesa di ogni sito, e riavviare Filo non la accorcia.

import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

const NOMI = ['dichiarata-r1.test', 'segnata-r1.test', 'rete-r2.test'];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM4YaMBAAL8AS3/gzpXAAAAAElFTkSuQmCC', 'base64');

async function sitiFinti() {
  const stato = { giu: true, richieste: [] };
  const server = createServer((req, res) => {
    const host = String(req.headers.host || '').split(':')[0];
    stato.richieste.push(`${host}${req.url}`);
    const path = req.url.split('?')[0];
    // Siti che l'icona la dichiarano nella pagina e non la tengono all'indirizzo di riserva.
    if (path === '/favicon.ico' && host !== 'rete-r2.test') { res.writeHead(404); res.end(); return; }
    if (path === '/icone/sito.png' || (host === 'rete-r2.test' && path === '/favicon.ico')) {
      if (stato.giu) { req.socket.destroy(); return; }
      res.writeHead(200, { 'content-type': 'image/png' });
      res.end(PNG);
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<!doctype html><html><head><title>Sito r1</title><link rel="icon" href="/icone/sito.png"></head><body>ciao</body></html>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    stato,
    porta: server.address().port,
    close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }),
  };
}

test.use({ hostInPiu: NOMI });

test('r1 una scheda chiusa mentre il server dell\'icona era giù, e una pagina che la versione uscita aveva segnato, riprendono l\'icona dichiarata', async ({ app }) => {
  test.setTimeout(120_000);
  const siti = await sitiFinti();
  const p = siti.porta;
  try {
    const url = `http://dichiarata-r1.test:${p}/`;
    // La scheda si apre col server dell'icona giù: l'unico tentativo della scheda è un guasto passeggero.
    await app.evaluate(async ({ BrowserWindow }, url) => {
      const win = BrowserWindow.getAllWindows().find((w) => !w._filoIncognito && w._filoTabs);
      const tm = win._filoTabs;
      const id = tm.openTab(url);
      const t0 = Date.now();
      while (Date.now() - t0 < 10000) {
        const tab = tm.tabs.find((t) => t.id === id);
        if (tab && tab.url === url && /Sito r1/.test(tab.title || '')) break;
        await new Promise((r) => setTimeout(r, 100));
      }
      await new Promise((r) => setTimeout(r, 1500));
      tm.closeTab(id);
    }, url);
    expect(siti.stato.richieste, 'la scheda non ha chiesto l\'icona dichiarata').toContain(`dichiarata-r1.test/icone/sito.png`);

    // Una pagina salvata che la 0.3.0 aveva segnato «senza icona» dopo un guasto passeggero: quel segno toglieva anche
    // l'indirizzo dichiarato.
    await app.evaluate(async () => {
      const { STORAGE_KEYS } = globalThis.SN_CONST;
      const chiave = STORAGE_KEYS.SAVED_PAGES;
      const r = await chrome.storage.local.get(chiave);
      const p = Number(globalThis.__portaR1);
      return p;
    }).catch(() => {});
    const { STORAGE_KEYS } = await app.evaluate(() => globalThis.SN_CONST);
    await app.evaluate(async (_e, { chiave, p }) => {
      const r = await chrome.storage.local.get(chiave);
      await chrome.storage.local.set({ [chiave]: [...(r[chiave] || []),
        { id: 'segnata-r1', url: `http://segnata-r1.test:${p}/`, title: 'Segnata r1', favicon: '', iconaMancante: true, savedAt: '2026-10-25T10:00:00.000Z' },
      ] });
    }, { chiave: STORAGE_KEYS.SAVED_PAGES, p });

    await expect.poll(() => app.evaluate(async (_e, url) => (await globalThis.SN_ARCHIVED_TABS.list()).some((t) => t.url === url), url),
      { timeout: 10_000 }).toBe(true);

    // Il server torna; i giri delle icone, passate le attese, non portano l'icona che la pagina dichiara.
    siti.stato.giu = false;
    for (const minuti of [11, 60, 300]) {
      await app.evaluate((_e, m) => globalThis.__filoIconeVecchie.crea({ adesso: () => Date.now() + m * 60 * 1000 }).completa(), minuti);
    }
    const voci = await app.evaluate(async (_e, url) => ({
      chiusa: (await globalThis.SN_ARCHIVED_TABS.list()).find((t) => t.url === url),
      segnata: (await globalThis.SN_SAVED_PAGES.list()).find((x) => x.id === 'segnata-r1'),
    }), url);
    expect(voci.chiusa.favicon, `scheda chiusa col globo: ${JSON.stringify(voci.chiusa)}`).toMatch(/^filo:\/\/icone\//);
    expect(voci.segnata.favicon, `pagina segnata col globo: ${JSON.stringify(voci.segnata)}`).toMatch(/^filo:\/\/icone\//);
  } finally {
    await siti.close();
  }
});

test('r2 dopo qualche ora di Wi-Fi che non porta fuori, tornata la rete e riavviato Filo, l\'icona arriva', async ({ app }) => {
  test.setTimeout(120_000);
  const siti = await sitiFinti();
  const p = siti.porta;
  try {
    const { STORAGE_KEYS } = await app.evaluate(() => globalThis.SN_CONST);
    await app.evaluate(async (_e, { chiave, p }) => {
      const r = await chrome.storage.local.get(chiave);
      await chrome.storage.local.set({ [chiave]: [...(r[chiave] || []),
        { id: 'rete-r2', url: `http://rete-r2.test:${p}/a`, title: 'Link r2', favicon: '', savedAt: '2026-12-01T10:00:00.000Z' },
      ] });
    }, { chiave: STORAGE_KEYS.SAVED_PAGES, p });

    // La connessione non porta fuori per tre ore e mezza: Filo resta aperto e i riprovi partono alla loro ora.
    const t0 = Date.now();
    for (const minuti of [0, 11, 52, 213]) {
      await app.evaluate((_e, t) => globalThis.__filoIconeVecchie.crea({ adesso: () => t }).completa(), t0 + minuti * 60 * 1000);
    }
    const dopoGuasto = await app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).find((x) => x.id === 'rete-r2'));
    expect(dopoGuasto.iconaTentativi).toBe(4);

    // La rete torna; l'utente riavvia Filo un'ora dopo: il giro dell'avvio deve portare l'icona.
    siti.stato.giu = false;
    await app.evaluate((_e, t) => globalThis.__filoIconeVecchie.crea({ adesso: () => t }).completa(), t0 + 5 * 60 * 60 * 1000);
    const voce = await app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).find((x) => x.id === 'rete-r2'));
    const prossimo = new Date(Number(voce.iconaRiprova) || 0).toISOString();
    expect(voce.favicon, `ancora col globo dopo il riavvio; prossimo tentativo ${prossimo}, ${Math.round((Number(voce.iconaRiprova) - t0) / 3600000)} ore dopo l'inizio del guasto`).toMatch(/^filo:\/\/icone\//);
  } finally {
    await siti.close();
  }
});
