// Verifica #1812 giro 4, rilievo 1: una richiesta per data con parole in più («puoi», «anche», «questa») trova le
// schede che non passano dal giudice (riassunto spento), come la stessa richiesta detta corta.

import { test, expect } from '../../fixtures/electron.mjs';

test('r1 col riassunto spento, una richiesta per data con parole in più propone le schede del periodo', async ({ app, openTab }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  const d = new Date();
  const g = (n, h) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, h, 0).toISOString();
  // Come le lascia la chiusura col riassunto spento: senza riassunto, col solo testo.
  await app.evaluate(async (_e, lista) => {
    for (const s of lista) {
      const e = await globalThis.SN_ARCHIVED_TABS.archive(s);
      await globalThis.SN_ARCHIVED_TABS.update(e.id, { senzaRiassunto: true, snippet: s.title });
    }
  }, [
    { url: 'https://oggi.test/', title: 'Oggi', closedAt: g(0, 0) },
    { url: 'https://ieri.test/', title: 'Ieri', closedAt: g(-1, 10) },
    { url: 'https://vecchia.test/', title: 'Dieci giorni fa', closedAt: g(-10, 10) },
  ]);
  const home = await openTab('filo://newtab/');
  const chiedi = (query, periodo) => home.evaluate(({ q, p }) => chrome.runtime.sendMessage({ type: 'archivio_da_cancellare', query: q, ...(p ? { periodo: p } : {}) }), { q: query, p: periodo });

  for (const q of ['puoi cancellare le pagine di ieri?', 'cancella anche quelle di ieri', 'voglio eliminare le pagine di ieri']) {
    const r = await chiedi(q);
    expect(r.ok, q).toBe(true);
    expect(r.results.map((x) => x.title), q).toEqual(['Ieri']);
  }
  // La finestra la dice la richiesta («questa settimana») o la passa il modello della chat: la parola «questa» non è un argomento.
  const r = await chiedi('cancella le pagine di questa settimana');
  expect(r.results.map((x) => x.title)).toContain('Oggi');
  expect(r.results.map((x) => x.title)).not.toContain('Dieci giorni fa');
  const ieri = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
  const giorno = `${ieri.getFullYear()}-${String(ieri.getMonth() + 1).padStart(2, '0')}-${String(ieri.getDate()).padStart(2, '0')}`;
  const c = await chiedi('pagine di ieri per favore', { da: giorno, a: giorno });
  expect(c.results.map((x) => x.title)).toEqual(['Ieri']);
});
