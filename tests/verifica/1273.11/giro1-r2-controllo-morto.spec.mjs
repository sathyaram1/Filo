// Verifica #1273.11 giro 1, rilievo 2: il sito usato per capire se a mancare è la connessione è il primo con un'icona; se
// quel sito è morto, un altro sito morto non va mai verso l'attesa settimanale e si richiede ogni dieci minuti per sempre.

import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

const NOMI = ['controllo-morto.test', 'anche-morto.test'];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM4YaMBAAL8AS3/gzpXAAAAAElFTkSuQmCC', 'base64');

async function siti() {
  const richieste = [];
  const server = createServer((req, res) => {
    richieste.push(`${String(req.headers.host || '').split(':')[0]}${req.url}`);
    res.writeHead(503); res.end('giù');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { richieste, porta: server.address().port, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }) };
}

test.use({ hostInPiu: NOMI });

test('r2 con il sito di controllo morto, un sito morto si richiede ogni dieci minuti invece di diradare i tentativi', async ({ app }) => {
  test.setTimeout(120_000);
  const s = await siti();
  const p = s.porta;
  try {
    const { STORAGE_KEYS } = await app.evaluate(() => globalThis.SN_CONST);
    // Una voce con l'icona già presa (la data: diventa una copia al primo giro), di un sito che poi è morto.
    await app.evaluate(async (_e, { chiave, p, png }) => {
      const r = await chrome.storage.local.get(chiave);
      await chrome.storage.local.set({ [chiave]: [...(r[chiave] || []),
        { id: 'conicona', url: `http://controllo-morto.test:${p}/a`, title: 'Con icona', favicon: `data:image/png;base64,${png}`, savedAt: '2026-12-01T10:00:00.000Z' },
      ] });
    }, { chiave: STORAGE_KEYS.SAVED_PAGES, p, png: PNG.toString('base64') });
    await app.evaluate(() => globalThis.__filoIconeVecchie.crea().completa());
    await expect.poll(async () => (await app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).find((x) => x.id === 'conicona')))?.favicon,
      { timeout: 15_000 }).toMatch(/^filo:\/\/icone\//);

    await app.evaluate(async (_e, { chiave, p }) => {
      const r = await chrome.storage.local.get(chiave);
      await chrome.storage.local.set({ [chiave]: [...(r[chiave] || []),
        { id: 'morta', url: `http://anche-morto.test:${p}/b`, title: 'Sito morto', favicon: '', savedAt: '2026-12-02T10:00:00.000Z' },
      ] });
    }, { chiave: STORAGE_KEYS.SAVED_PAGES, p });
    const morta = () => app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).find((x) => x.id === 'morta'));
    // Tre giri a distanza crescente, ognuno dopo l'attesa che il precedente avrebbe dovuto fissare.
    for (const avanti of [0, 11, 60]) {
      await app.evaluate((_e, ms) => globalThis.__filoIconeVecchie.crea({ adesso: () => Date.now() + ms }).completa(), avanti * 60 * 1000);
    }
    const v = await morta();
    expect(s.richieste.filter((r) => r.startsWith('anche-morto.test/favicon.ico')).length).toBeGreaterThanOrEqual(3);
    expect(Number(v.iconaTentativi) || 0, 'i tentativi verso un sito morto non contano: il riprovo resta a dieci minuti per sempre')
      .toBeGreaterThanOrEqual(2);
  } finally {
    await s.close();
  }
});
