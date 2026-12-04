// Verifica #1812, giro 1, rilievo 3: col riassunto spento una richiesta per data con un verbo non trova niente.
import { test, expect } from '../../fixtures/electron.mjs';

const giorno = (deltaGiorni, ore) => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + deltaGiorni, ore, 0).toISOString();
};

test('r3 riassunto spento: «cancella le pagine che ho visitato ieri» propone quelle di ieri', async ({ app, openTab }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  await app.evaluate(async (_e, lista) => { for (const s of lista) await globalThis.SN_ARCHIVED_TABS.archive(s); }, [
    { url: 'https://oggi-uno.test/', title: 'Oggi uno', closedAt: giorno(0, 0) },
    { url: 'https://ieri-uno.test/', title: 'Ieri uno', closedAt: giorno(-1, 9) },
    { url: 'https://ieri-due.test/', title: 'Ieri due', closedAt: giorno(-1, 20) },
  ]);
  // Col riassunto spento la chiusura segna così ogni scheda (il testo resta sul computer).
  await app.evaluate(async () => {
    for (const e of await globalThis.SN_ARCHIVED_TABS.list()) await globalThis.SN_ARCHIVED_TABS.update(e.id, { senzaRiassunto: true, snippet: e.title });
  });
  const home = await openTab('filo://newtab/');
  // Come la manda il modello della chat: la richiesta e la finestra che ci ha letto.
  for (const query of ['le pagine che ho visitato ieri', 'le pagine che ho aperto ieri']) {
    const r = await home.evaluate((q) => chrome.runtime.sendMessage({ type: 'archivio_da_cancellare', query: q, periodo: { periodo: 'ieri' } }), query);
    expect(r.ok, query).toBe(true);
    expect((r.results || []).map((x) => x.title).sort(), query).toEqual(['Ieri due', 'Ieri uno']);
  }
});
