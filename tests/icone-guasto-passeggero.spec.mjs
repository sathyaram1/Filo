// #1273.2 — l'icona di una voce senza copia che al primo tentativo trova un guasto passeggero (server in difficoltà,
// connessione caduta, troppe richieste) non resta generica per sempre: al giro dopo, col server tornato, arriva. Un sito che
// risponde «non c'è» resta col globo e non si richiede. I siti sono un server locale che annota ogni richiesta.

import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'tests', '.shots');
const NOMI = ['vecchia-guasto.test', 'img-guasto.test', 'link-guasto.test', 'chiusa-guasto.test', 'sparita-guasto.test'];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM4YaMBAAL8AS3/gzpXAAAAAElFTkSuQmCC', 'base64');

async function sitiFinti() {
  const stato = { giu: true, richieste: [] };
  const server = createServer((req, res) => {
    const host = String(req.headers.host || '').split(':')[0];
    stato.richieste.push(`${host}${req.url}`);
    if (host === 'sparita-guasto.test') { res.writeHead(404); res.end(); return; }
    if (stato.giu) {
      // Tre guasti diversi: il server in difficoltà, la connessione che cade, troppe richieste.
      if (host === 'img-guasto.test') { res.writeHead(503); res.end('in manutenzione'); return; }
      if (host === 'link-guasto.test') { req.socket.destroy(); return; }
      res.writeHead(429); res.end(); return;
    }
    res.writeHead(200, { 'content-type': 'image/png' });
    res.end(PNG);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    stato,
    porta: server.address().port,
    quante: (host) => stato.richieste.filter((r) => r.startsWith(`${host}/`)).length,
    close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }),
  };
}

test.use({ hostInPiu: NOMI });

test('pagina di prima, link salvato e scheda chiusa: l\'icona che al primo tentativo trova il server giù arriva al giro dopo', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const siti = await sitiFinti();
  const p = siti.porta;
  try {
    const { STORAGE_KEYS } = await app.evaluate(() => globalThis.SN_CONST);
    await app.evaluate(async (_e, { chiave, p }) => {
      const r = await chrome.storage.local.get(chiave);
      await chrome.storage.local.set({ [chiave]: [...(r[chiave] || []),
        // Salvata prima che Filo tenesse la copia: dichiarava l'icona su un altro host.
        { id: 'di-prima', url: `http://vecchia-guasto.test:${p}/a`, title: 'Pagina di prima', favicon: `http://img-guasto.test:${p}/v.png`, savedAt: '2026-10-01T10:00:00.000Z' },
        { id: 'link', url: `http://link-guasto.test:${p}/x`, title: 'Link salvato', favicon: '', savedAt: '2026-10-02T10:00:00.000Z' },
        { id: 'sparita', url: `http://sparita-guasto.test:${p}/c`, title: 'Sito senza icona', favicon: '', savedAt: '2026-10-03T10:00:00.000Z' },
      ] });
      await globalThis.SN_ARCHIVED_TABS.importa([{ id: 'chiusa', url: `http://chiusa-guasto.test:${p}/`, title: 'Scheda chiusa', favicon: '', closedAt: '2026-10-04T10:00:00.000Z' }]);
    }, { chiave: STORAGE_KEYS.SAVED_PAGES, p });

    const voci = () => app.evaluate(async () => {
      const tutte = [...await globalThis.SN_SAVED_PAGES.list(), ...await globalThis.SN_ARCHIVED_TABS.list()];
      return Object.fromEntries(tutte.filter((v) => /guasto/.test(v.url)).map((v) => [v.id, v]));
    });

    // Primo giro col server giù.
    await app.evaluate(() => globalThis.__filoIconeVecchie.completa());
    await expect.poll(async () => { const v = await voci(); return ['di-prima', 'link', 'chiusa'].map((id) => v[id] && v[id].iconaTentativi); },
      { timeout: 20_000 }).toEqual([1, 1, 1]);
    const prima = await voci();
    for (const id of ['di-prima', 'link', 'chiusa']) {
      expect(prima[id].iconaAssente, `${id}: un guasto passeggero l'ha chiusa`).toBeUndefined();
      expect(prima[id].favicon).toBe('');
    }
    expect(prima.sparita.iconaAssente, 'il sito ha risposto che non c\'è').toBe(true);
    // L'indirizzo solito e la home (#1273.11), ognuno con la domanda sul rimando.
    const sparita = siti.quante('sparita-guasto.test');
    expect(sparita).toBeGreaterThan(0);

    // Subito dopo non si richiede niente: il guasto aspetta la sua ora.
    const chiestePrima = siti.stato.richieste.length;
    await app.evaluate(() => globalThis.__filoIconeVecchie.completa());
    expect(siti.stato.richieste.slice(chiestePrima)).toEqual([]);

    const home = await openTab('filo://home/home.html');
    const dominio = (t) => home.locator('.sn-card', { hasText: t }).locator('.sn-card-domain');
    await expect(dominio('Pagina di prima').locator('.sn-card-ico svg')).toHaveCount(1, { timeout: 15_000 });

    // Il server torna; il giro dopo, passata l'attesa, porta le icone, e la home le mostra senza ricaricare.
    siti.stato.giu = false;
    await app.evaluate(() => globalThis.__filoIconeVecchie.crea({ adesso: () => Date.now() + 11 * 60 * 1000 }).completa());
    const dopo = await voci();
    for (const id of ['di-prima', 'link', 'chiusa']) {
      expect(dopo[id].favicon, `${id} senza icona col server tornato`).toMatch(/^filo:\/\/icone\//);
      expect(dopo[id].iconaTentativi).toBeUndefined();
    }
    expect(siti.quante('sparita-guasto.test'), 'il sito che ha risposto «non c\'è» non si richiede').toBe(sparita);
    for (const t of ['Pagina di prima', 'Link salvato']) {
      await expect(dominio(t).locator('img'), t).toHaveAttribute('src', /^filo:\/\/icone\//, { timeout: 10_000 });
      await expect.poll(() => dominio(t).locator('img').evaluate((i) => i.complete && i.naturalWidth), { timeout: 10_000 }).toBe(1);
    }
    await expect(dominio('Sito senza icona').locator('.sn-card-ico svg')).toHaveCount(1);
    mkdirSync(SHOTS, { recursive: true });
    await home.locator('.sn-card', { hasText: 'Pagina di prima' }).screenshot({ path: join(SHOTS, 'icone-guasto-passeggero.png') });
  } finally {
    await siti.close();
  }
});
