// #1273.11 — l'icona di una voce senza copia arriva anche quando il sito la tiene in un percorso suo (la scheda chiusa ricorda
// l'indirizzo che la pagina dichiarava, il link salvato lo legge nella home), e un portale d'accesso che rimanda a una pagina
// di rifiuto o risponde lui al posto del sito non chiude la voce col globo. I siti sono un server locale che annota le richieste.

import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';

const NOMI = ['altrove-icona.test', 'altrove-link.test', 'portale-rifiuto.test', 'portale-intercetta.test', 'login.portale-wifi.test', 'altrove-bloccata.test'];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM4YaMBAAL8AS3/gzpXAAAAAElFTkSuQmCC', 'base64');

async function sitiFinti() {
  const stato = { giu: true, portale: true, richieste: [] };
  const server = createServer((req, res) => {
    const host = String(req.headers.host || '').split(':')[0];
    const porta = server.address().port;
    stato.richieste.push(`${host}${req.url}`);
    const html = (corpo) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(`<!doctype html><html><head><meta charset="utf-8">${corpo}`); };
    const png = () => { res.writeHead(200, { 'content-type': 'image/png' }); res.end(PNG); };
    const nonCe = () => { res.writeHead(404); res.end('non trovato'); };
    if (host === 'login.portale-wifi.test') { res.writeHead(403); res.end('accesso negato'); return; }
    if (host === 'portale-rifiuto.test' && stato.portale) {
      res.writeHead(302, { location: `http://login.portale-wifi.test:${porta}/accedi` });
      res.end();
      return;
    }
    // Il portale che intercetta risponde con la sua pagina a qualunque indirizzo, senza rimandi.
    if (host === 'portale-intercetta.test' && stato.portale) { html('<title>Accedi al Wi-Fi</title></head><body>Accedi</body></html>'); return; }
    // La pagina bloccata: dichiara l'icona, poi il suo script non restituisce più il controllo e il salvataggio non lo prende lei.
    if (host === 'altrove-bloccata.test') {
      if (req.url === '/statico/b.png') { res.writeHead(503); res.end('in manutenzione'); return; }
      if (req.url === '/favicon.ico') { nonCe(); return; }
      html('<title>Bloccata</title><link rel="icon" href="/statico/b.png"></head><body><h1>Bloccata</h1><script>window.blocca = () => { for (;;) {} };</script></body></html>');
      return;
    }
    if (host === 'altrove-icona.test') {
      if (req.url === '/statico/logo.png') { if (stato.giu) { res.writeHead(503); res.end('in manutenzione'); } else png(); return; }
      if (req.url === '/favicon.ico') { nonCe(); return; }
      html('<title>Icona altrove</title><link rel="icon" href="/statico/logo.png"></head><body><h1>Pagina</h1></body></html>');
      return;
    }
    if (host === 'altrove-link.test') {
      if (req.url === '/') { html('<title>Home</title><link rel="shortcut icon" href="/img/i.png"></head><body></body></html>'); return; }
      if (req.url === '/img/i.png') { png(); return; }
      nonCe();
      return;
    }
    if (req.url === '/favicon.ico') { png(); return; }
    nonCe();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    stato,
    porta: server.address().port,
    close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }),
  };
}

test.use({ hostInPiu: NOMI });

test('scheda chiusa e link salvato di siti che tengono l’icona altrove, e due portali d’accesso: le icone arrivano quando il sito torna', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const siti = await sitiFinti();
  const p = siti.porta;
  try {
    // La scheda apre la pagina mentre il server dell'icona è giù: l'icona non arriva, e la scheda si chiude così.
    const pagina = `http://altrove-icona.test:${p}/articolo`;
    await openTab(pagina);
    const scheda = () => app.evaluate(({ BrowserWindow }, u) => {
      const t = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.tabs.find((x) => x.url === u);
      return t ? { id: t.id, favicon: t.favicon || '', dichiarate: t._iconeDichiarate || null } : null;
    }, pagina);
    // La pagina ha detto la sua icona, e la richiesta è tornata col 503.
    await expect.poll(async () => (await scheda())?.dichiarate?.lista, { timeout: 15_000 }).toEqual([`http://altrove-icona.test:${p}/statico/logo.png`]);
    await expect.poll(() => app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)
      ._filoTabs.tabs.find((x) => x.url === u)._origineIcona, pagina), { timeout: 15_000 }).toBe(`http://altrove-icona.test:${p}`);
    const aperta = await scheda();
    expect(aperta.favicon, 'col server giù la scheda non doveva avere l’icona').toBe('');
    await shell.evaluate((i) => window.filoShell.tabs.close(i), aperta.id);
    const archiviata = () => app.evaluate(async (_, u) => (await globalThis.SN_ARCHIVED_TABS.list()).find((t) => t.url === u), pagina);
    await expect.poll(async () => !!(await archiviata()), { timeout: 20_000, message: 'la scheda chiusa non è entrata in archivio' }).toBe(true);
    expect((await archiviata()).faviconDaChiedere, 'la scheda chiusa ha perso l’indirizzo che la pagina dichiarava')
      .toBe(`http://altrove-icona.test:${p}/statico/logo.png`);

    const { STORAGE_KEYS } = await app.evaluate(() => globalThis.SN_CONST);
    await app.evaluate(async (_e, { chiave, p }) => {
      const r = await chrome.storage.local.get(chiave);
      await chrome.storage.local.set({ [chiave]: [...(r[chiave] || []),
        { id: 'link', url: `http://altrove-link.test:${p}/ricetta`, title: 'Link di un sito con l’icona altrove', favicon: '', savedAt: '2026-12-01T10:00:00.000Z' },
        { id: 'rifiuto', url: `http://portale-rifiuto.test:${p}/a`, title: 'Salvato col portale che rifiuta', favicon: '', savedAt: '2026-12-01T10:00:00.000Z' },
        { id: 'intercetta', url: `http://portale-intercetta.test:${p}/b`, title: 'Salvato col portale che intercetta', favicon: '', savedAt: '2026-12-01T10:00:00.000Z' },
      ] });
    }, { chiave: STORAGE_KEYS.SAVED_PAGES, p });
    const salvata = (id) => app.evaluate(async (_, i) => (await globalThis.SN_SAVED_PAGES.list()).find((x) => x.id === i), id);

    const inizio = Date.now();
    await app.evaluate(() => globalThis.__filoIconeVecchie.completa());
    const durata = Date.now() - inizio;
    // Il link: all'indirizzo solito «non c'è», la home dice dove sta.
    await expect.poll(async () => (await salvata('link'))?.favicon, { timeout: 15_000, message: 'l’icona dichiarata nella home non è arrivata' }).toMatch(/^filo:\/\/icone\//);
    expect(siti.stato.richieste).toContain('altrove-link.test/');
    for (const id of ['rifiuto', 'intercetta']) {
      const v = await salvata(id);
      expect(v.iconaAssente, `${id}: la risposta del portale è stata presa per «il sito non ha icona»`).toBeUndefined();
      expect(v.iconaTentativi, id).toBe(1);
    }
    const ch = await archiviata();
    expect(ch.iconaAssente).toBeUndefined();
    expect(ch.iconaTentativi).toBe(1);
    expect(siti.stato.richieste.some((r) => r.startsWith('login.portale-wifi.test')), 'la richiesta doveva finire sul portale').toBe(true);

    // Il server dell'icona torna e i portali spariscono: passata l'attesa, arrivano tutte.
    siti.stato.giu = false;
    siti.stato.portale = false;
    await app.evaluate(() => globalThis.__filoIconeVecchie.crea({ adesso: () => Date.now() + 11 * 60 * 1000 }).completa());
    for (const id of ['rifiuto', 'intercetta']) {
      await expect.poll(async () => (await salvata(id))?.favicon, { timeout: 15_000, message: `${id}: l’icona non è arrivata` }).toMatch(/^filo:\/\/icone\//);
    }
    await expect.poll(async () => (await archiviata())?.favicon, { timeout: 15_000, message: 'la scheda chiusa è rimasta col globo' }).toMatch(/^filo:\/\/icone\//);
    expect(siti.stato.richieste.filter((r) => r === 'altrove-icona.test/statico/logo.png').length, 'si chiede l’indirizzo dichiarato')
      .toBeGreaterThanOrEqual(3);
    console.log(`giro delle icone con la lettura della home: ${durata} ms`);
  } finally {
    await siti.close();
  }
});

test('salva per dopo su una pagina bloccata la cui icona non è arrivata: la voce ricorda l’indirizzo che la pagina dichiarava', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const siti = await sitiFinti();
  try {
    const pagina = `http://altrove-bloccata.test:${siti.porta}/articolo`;
    const dichiarata = `http://altrove-bloccata.test:${siti.porta}/statico/b.png`;
    const pg = await openTab(pagina);
    const scheda = () => app.evaluate(({ BrowserWindow }, u) => {
      const t = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.tabs.find((x) => x.url === u);
      return t ? { favicon: t.favicon || '', lista: t._iconeDichiarate?.lista || null, origine: t._origineIcona || '' } : null;
    }, pagina);
    await expect.poll(async () => (await scheda())?.lista, { timeout: 15_000 }).toEqual([dichiarata]);
    await expect.poll(async () => (await scheda())?.origine, { timeout: 15_000 }).toBe(`http://altrove-bloccata.test:${siti.porta}`);
    expect((await scheda()).favicon).toBe('');
    console.log('DEBUG', JSON.stringify(await app.evaluate(({ BrowserWindow }, u) => {
      const t = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.tabs.find((x) => x.url === u);
      return { d: t._iconeDichiarate, proxy: t.proxy || null, r: require('/tmp/filo-lavori/1/src/main/services/iconeVecchie.js').dichiarataDa(t, u) };
    }, pagina)));
    pg.evaluate(() => setTimeout(() => window.blocca(), 0)).catch(() => {});
    await new Promise((r) => setTimeout(r, 500));
    await app.evaluate(({ BrowserWindow }) => {
      globalThis.__filoShortcuts.dispatch('save-for-later', BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito));
    });
    let voce = null;
    await expect.poll(async () => {
      voce = await app.evaluate(async (_e, u) => (await globalThis.SN_SAVED_PAGES.list()).find((p) => p.url === u) || null, pagina);
      return !!voce;
    }, { timeout: 15_000, message: 'la pagina bloccata non si è salvata' }).toBe(true);
    expect(voce.favicon).toBe('');
    expect(voce.faviconDaChiedere, `la voce ha perso l’indirizzo che la pagina dichiarava: ${JSON.stringify({ ...voce, thumbnail: undefined })} ${JSON.stringify(siti.stato.richieste)}`).toBe(dichiarata);
  } finally {
    await siti.close();
  }
});
