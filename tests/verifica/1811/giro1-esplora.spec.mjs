// Esplorazione del giro 1 di #1811: strade del blocco per categorie non coperte dalla prova del lavoro.
import { createServer } from 'node:http';
import { test as base, expect, schede, apri } from '../../helpers/reteFinta.mjs';

const PAGINA_BLOCCATA = /^filo:\/\/error\/error\.html\?.*code=blocked/;

const test = base.extend({
  rete: async ({}, use) => {
    const pagine = new Map();
    const colpi = new Map();
    const server = createServer((req, res) => {
      const host = String(req.headers.host || '').split(':')[0];
      const path = req.url.split('?')[0];
      const k = `${host}${path}`;
      colpi.set(k, (colpi.get(k) || 0) + 1);
      const r = pagine.get(k);
      if (!r) { res.writeHead(404); res.end('no'); return; }
      if (r.to) { res.writeHead(302, { Location: r.to }); res.end(); return; }
      const html = typeof r.html === 'function' ? r.html(colpi.get(k)) : r.html;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><meta charset="utf-8">${html}`);
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;
    await use({
      port,
      colpi: (host, path) => colpi.get(`${host}${path}`) || 0,
      pagina(host, path, html) { pagine.set(`${host}${path}`, { html }); return `http://${host}${path}`; },
      rimbalzo(host, path, to) { pagine.set(`${host}${path}`, { to }); return `http://${host}${path}`; },
    });
    try { server.closeAllConnections?.(); } catch (_) {}
    await new Promise((r) => server.close(r));
  },
});

async function categorie(app, shell, siteBlock, liste = {}) {
  await shell.evaluate((sb) => window.filoShell.message({ type: 'update_settings', settings: { security: { siteBlock: sb } } }), siteBlock);
  await shell.evaluate(() => new Promise((r) => setTimeout(r, 300)));
  await app.evaluate((_e, l) => {
    globalThis.SN_CATEGORIE_MAIN.perProve.liste(l);
    globalThis.SN_CATEGORIE_MAIN.perProve.svuota();
  }, liste);
}

async function modelloPagine(app, bloccati, ms = 0) {
  await app.evaluate((_e, [b, attesa]) => {
    globalThis.__catChiamate = [];
    globalThis.SN_CATEGORIE_MAIN.usaModello(async (action, messages) => {
      const testo = messages.map((m) => m.content).join('\n');
      globalThis.__catChiamate.push({ action, testo });
      await new Promise((r) => setTimeout(r, attesa));
      const host = b.find((h) => testo.includes(`://${h}`));
      return JSON.stringify({ categoria: host ? 'violenza' : null });
    });
  }, [bloccati, ms]);
}

const finestraCon = (app, testo) => Promise.all(app.windows().map(async (w) => {
  try { return (await w.evaluate((t) => !!document.body && document.body.innerText.includes(t), testo)) ? w : null; } catch (_) { return null; }
})).then((l) => l.find(Boolean) || null);

async function seguiCopertura(app) {
  await app.evaluate(({ webContents }) => {
    globalThis.__coperte = [];
    clearInterval(globalThis.__copTimer);
    globalThis.__copTimer = setInterval(() => {
      for (const wc of webContents.getAllWebContents()) {
        try { const u = wc.getURL(); if (/code=controllo/.test(u) && !globalThis.__coperte.includes(u)) globalThis.__coperte.push(u); } catch (_) {}
      }
    }, 20);
  });
  return () => app.evaluate(() => globalThis.__coperte.slice());
}

test('E1 pagina aperta dall\'utente che rimbalza sullo stesso sito: si vede subito', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await categorie(app, shell, { categorie: ['violenza'], categorieElenchi: { violenza: '' }, categoriePagine: true });
  await modelloPagine(app, [], 4000);
  rete.pagina('sito.test', '/it/', '<h1>PAGINA DELL UTENTE</h1>');
  const url = rete.rimbalzo('sito.test', '/', 'http://sito.test/it/');
  const coperte = await seguiCopertura(app);
  const t0 = Date.now();
  await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  await expect.poll(async () => !!(await finestraCon(app, 'PAGINA DELL UTENTE')), { timeout: 2500 }).toBe(true);
  test.info().annotations.push({ type: 'attesa', description: `visibile dopo ${Date.now() - t0} ms` });
  expect(await coperte()).toEqual([]);
});

test('E2 link con rimbalzo verso un sito sconosciuto: la pagina di arrivo si chiede una volta sola', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await categorie(app, shell, { categorie: ['violenza'], categorieElenchi: { violenza: '' }, categoriePagine: true });
  await modelloPagine(app, [], 200);
  rete.pagina('libero.test', '/magic', (n) => (n === 1 ? '<h1>ACCESSO RIUSCITO</h1>' : '<h1>LINK GIA USATO</h1>'));
  const url = rete.rimbalzo('tracker.test', '/c', 'http://libero.test/magic');
  await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  await expect.poll(async () => !!(await finestraCon(app, 'ACCESSO RIUSCITO')) || !!(await finestraCon(app, 'LINK GIA USATO')), { timeout: 15_000 }).toBe(true);
  test.info().annotations.push({ type: 'colpi', description: `libero.test/magic chiesta ${rete.colpi('libero.test', '/magic')} volte` });
  expect(await finestraCon(app, 'ACCESSO RIUSCITO')).not.toBeNull();
});

test('E3 indirizzo scritto verso un sito di un elenco: bloccato, Apri comunque carica', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await categorie(app, shell, { categorie: ['siti porno'], categorieElenchi: { 'siti porno': 'porn' }, categoriePagine: false }, { porn: ['blocked.test'] });
  const url = rete.pagina('blocked.test', '/x', '<h1>CONTENUTO X</h1>');
  await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  await shell.waitForTimeout(2000);
  const tutte = await schede(app);
  test.info().annotations.push({ type: 'schede', description: JSON.stringify(tutte) });
  expect(tutte.filter((u) => u.startsWith('http://blocked.test'))).toEqual([]);
  expect(await finestraCon(app, 'CONTENUTO X')).toBeNull();
});

test('E4 rinvio del server verso un sito di un elenco: bloccato', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await categorie(app, shell, { categorie: ['siti porno'], categorieElenchi: { 'siti porno': 'porn' }, categoriePagine: false }, { porn: ['blocked.test'] });
  rete.pagina('blocked.test', '/y', '<h1>CONTENUTO Y</h1>');
  const url = rete.rimbalzo('accorcia.test', '/r', 'http://blocked.test/y');
  await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  await shell.waitForTimeout(2500);
  expect(await finestraCon(app, 'CONTENUTO Y')).toBeNull();
  expect((await schede(app)).filter((u) => u.startsWith('http://blocked.test'))).toEqual([]);
});

test('E5 la pagina cambia indirizzo da sola verso un sito sconosciuto bloccato: mai visibile', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await categorie(app, shell, { categorie: ['violenza'], categorieElenchi: { violenza: '' }, categoriePagine: true });
  await modelloPagine(app, ['accorcia.test'], 800);
  rete.pagina('accorcia.test', '/z', '<h1>SALTO SCONOSCIUTO</h1>');
  // sito.test viene giudicato libero prima del salto.
  const url = rete.pagina('sito.test', '/', '<h1>partenza</h1><script>setTimeout(() => { location.href = "http://accorcia.test/z"; }, 2500)</script>');
  await apri(app, shell, url);
  await expect.poll(() => app.windows().some((w) => PAGINA_BLOCCATA.test(w.url()) && w.url().includes('accorcia.test')), { timeout: 15_000 }).toBe(true);
});
