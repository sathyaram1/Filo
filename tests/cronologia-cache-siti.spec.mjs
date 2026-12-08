// Cancellare schede chiuse o pagine visitate toglie dalla cache le copie dei loro siti e di ciò che quei siti hanno preso
// da altri indirizzi (#825.1, #1810 r1 e r5), anche nei barattoli dei siti in Privacy (#1810.1). Ogni strada da sola.
// Dopo un riavvio: tests/cronologia-cache-siti-riavvio.spec.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  serverContato, conti, visita, naviga, privacy, registrabile, cancellaPagine, togliSchedeChiuse,
} from './helpers/cacheContata.mjs';

test('togliendo le sole schede chiuse va via la cache del sito e di ciò che ha preso altrove', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const srv = await serverContato();
  try {
    const url = `${srv.origin}/sito-schede`;
    await visita(app, shell, srv, url);
    await visita(app, shell, srv, url);
    expect(conti(srv, url), 'la seconda volta tutto dalla cache').toEqual([1, 1]);
    await togliSchedeChiuse(app, url);
    await new Promise((r) => setTimeout(r, 1500));
    await visita(app, shell, srv, url);
    expect(conti(srv, url)).toEqual([2, 2]);
  } finally { await srv.chiudi(); }
});

test('togliendo le sole pagine del filo va via la cache anche di un sito lasciato per un altro, con la scheda ancora aperta', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const srv = await serverContato();
  try {
    const url = `${srv.origin}/sito-filo`;
    await visita(app, shell, srv, url);
    const t = await visita(app, shell, srv, url, { chiudi: false });
    expect(conti(srv, url)).toEqual([1, 1]);
    await naviga(app, shell, t.id, `${srv.altrove}/altro`);
    // Solo il filo: le schede chiuse restano dove sono.
    const schedePrima = await app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.list()).length);
    await cancellaPagine(app, url, { schedeChiuse: false });
    expect(await app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.list()).length)).toBe(schedePrima);
    await new Promise((r) => setTimeout(r, 1500));
    await visita(app, shell, srv, url);
    expect(conti(srv, url)).toEqual([2, 2]);
  } finally { await srv.chiudi(); }
});

test('svuotando tutte le schede chiuse va via la loro cache', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const srv = await serverContato();
  try {
    const url = `${srv.origin}/sito-svuota`;
    await visita(app, shell, srv, url);
    await visita(app, shell, srv, url);
    expect(conti(srv, url)).toEqual([1, 1]);
    await app.evaluate(() => globalThis.SN_ARCHIVED_TABS.clear());
    await new Promise((r) => setTimeout(r, 1500));
    await visita(app, shell, srv, url);
    expect(conti(srv, url)).toEqual([2, 2]);
  } finally { await srv.chiudi(); }
});

// Il ricordo che regge un riavvio sta sul disco: una pagina in incognito non ci lascia niente, una normale sì.
test('una pagina in incognito non lascia sul disco da dove il sito ha preso le sue copie', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const srv = await serverContato();
  try {
    const file = join(await app.evaluate(() => process.env.FILO_USER_DATA), 'cache-siti-terzi.json');
    const leggi = () => { try { return readFileSync(file, 'utf8'); } catch (_) { return ''; } };
    await shell.evaluate(() => window.filoShell.openIncognito());
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((x) => x._filoIncognito && x._filoTabs)), { timeout: 15_000 }).toBe(true);
    const segreta = `${srv.origin}/sito-incognito`;
    await app.evaluate(({ BrowserWindow }, u) => {
      BrowserWindow.getAllWindows().find((x) => x._filoIncognito)._filoTabs.openTab(u, { activate: true });
    }, segreta);
    await expect.poll(() => conti(srv, segreta), { timeout: 20_000 }).toEqual([1, 1]);
    const normale = `${srv.pubblico}/sito-normale`;
    await visita(app, shell, srv, normale);
    await expect.poll(leggi, { timeout: 10_000 }).toContain(srv.pubblico);
    expect(await leggi()).not.toContain(srv.origin);
  } finally { await srv.chiudi(); }
});

// In Privacy ogni sito ha la sua sessione: il fidato un barattolo che resta, gli altri uno che muore con le loro schede.
// Una scheda del sito non fidato resta aperta per tutta la prova: senza, il barattolo se ne andrebbe da solo con la cache.
test.describe('nei barattoli dei siti in Privacy', () => {
  test.use({ hostInPiu: ['sito-due.test'] });

  test('sito fidato: togliendo le schede chiuse va via la cache del suo barattolo, anche quella presa altrove', async ({ app, shell }) => {
    test.setTimeout(90_000);
    const srv = await serverContato();
    try {
      await privacy(app, shell, [await registrabile(app, `${srv.pubblico}/`)]);
      const url = `${srv.pubblico}/sito-fidato`;
      await visita(app, shell, srv, url, { sessione: 'fidato' });
      await visita(app, shell, srv, url, { sessione: 'fidato' });
      expect(conti(srv, url), 'la seconda volta tutto dalla cache').toEqual([1, 1]);
      await togliSchedeChiuse(app, url);
      await new Promise((r) => setTimeout(r, 1500));
      await visita(app, shell, srv, url, { sessione: 'fidato' });
      expect(conti(srv, url), '[sito, altro indirizzo]').toEqual([2, 2]);
    } finally { await srv.chiudi(); }
  });

  test('sito non fidato: togliendo le sue pagine va via la cache del suo barattolo, anche quella presa altrove', async ({ app, shell }) => {
    test.setTimeout(90_000);
    const srv = await serverContato();
    try {
      await privacy(app, shell, []);
      const url = `${srv.pubblico}/sito-effimero`;
      await visita(app, shell, srv, url, { chiudi: false, sessione: 'effimero' });
      await visita(app, shell, srv, url, { sessione: 'effimero' });
      expect(conti(srv, url), 'la seconda volta tutto dalla cache').toEqual([1, 1]);
      await cancellaPagine(app, url);
      await new Promise((r) => setTimeout(r, 1500));
      await visita(app, shell, srv, url, { sessione: 'effimero' });
      expect(conti(srv, url), '[sito, altro indirizzo]').toEqual([2, 2]);
    } finally { await srv.chiudi(); }
  });

  test('«Svuota la cache» toglie anche quella dei barattoli, fidati e non', async ({ app, shell }) => {
    test.setTimeout(120_000);
    const srv = await serverContato();
    try {
      await privacy(app, shell, [await registrabile(app, `${srv.pubblico}/`)]);
      const porta = new URL(srv.pubblico).port;
      const fidato = `${srv.pubblico}/sito-fidato-svuota`;
      const effimero = `http://sito-due.test:${porta}/sito-effimero-svuota`;
      await visita(app, shell, srv, fidato, { sessione: 'fidato' });
      await visita(app, shell, srv, fidato, { sessione: 'fidato' });
      await visita(app, shell, srv, effimero, { chiudi: false, sessione: 'effimero' });
      await visita(app, shell, srv, effimero, { sessione: 'effimero' });
      expect([conti(srv, fidato), conti(srv, effimero)], 'la seconda volta tutto dalla cache').toEqual([[1, 1], [1, 1]]);
      expect(await app.evaluate(() => globalThis.SN_CACHE_SITI.svuota())).toBe(true);
      await visita(app, shell, srv, fidato, { sessione: 'fidato' });
      await visita(app, shell, srv, effimero, { sessione: 'effimero' });
      expect([conti(srv, fidato), conti(srv, effimero)], '[sito, altro indirizzo] del fidato e del non fidato').toEqual([[2, 2], [2, 2]]);
    } finally { await srv.chiudi(); }
  });
});
