// Verifica #1811 giro 2: le strade del blocco per categorie e il verdetto del modello, viste dall'utente.
import { test, expect, schede, apri } from '../../helpers/reteFinta.mjs';

const PAGINA_BLOCCATA = /^filo:\/\/error\/error\.html\?.*code=blocked/;
const VIOLENZA = { categorie: ['violenza'], categorieElenchi: { violenza: '' }, categoriePagine: true };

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

test('falso positivo: spento il riconoscimento delle pagine, il sito giudicato dal modello si riapre', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await categorie(app, shell, VIOLENZA);
  await modelloPagine(app, ['tracker.test'], 200);
  const url = rete.pagina('tracker.test', '/', '<h1>SITO GIUSTO</h1>');
  await apri(app, shell, url);
  await expect.poll(async () => (await schede(app)).some((u) => PAGINA_BLOCCATA.test(u) && u.includes('tracker.test')), { timeout: 10_000 }).toBe(true);
  // L'utente vede un blocco sbagliato e spegne «Riconosci anche i siti che nessun elenco conosce».
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { siteBlock: { categoriePagine: false } } } }));
  await shell.evaluate(() => new Promise((r) => setTimeout(r, 500)));
  expect(await app.evaluate(() => globalThis.SN_CATEGORIE_MAIN.stato().pagine)).toBe(false);
  await shell.evaluate((u) => window.filoShell.tabs.open(u), rete.pagina('tracker.test', '/altra', '<h1>SITO GIUSTO</h1>'));
  await shell.waitForTimeout(2500);
  console.log('schede:', await schede(app));
  expect(await finestraCon(app, 'SITO GIUSTO'), 'col riconoscimento spento il sito si apre').not.toBeNull();
});

test('strade: indirizzo scritto con rinvio, rinvio da un sito libero, indietro, scheda già aperta', async ({ app, shell, rete }) => {
  test.setTimeout(90_000);
  rete.pagina('www.blocked.test', '/', '<h1>CASINO VERO</h1>');
  rete.rimbalzo('blocked.test', '/casa', 'http://www.blocked.test/');
  rete.pagina('blocked.test', '/prima', '<h1>VISTA PRIMA</h1>');
  // Scheda già aperta prima della categoria, poi un altro sito nella stessa scheda.
  await apri(app, shell, 'http://blocked.test/prima');
  await expect.poll(async () => !!(await finestraCon(app, 'VISTA PRIMA')), { timeout: 8000 }).toBe(true);
  await categorie(app, shell, { categorie: ['scommesse'], categorieElenchi: { scommesse: 'gambling' }, categoriePagine: false }, { gambling: ['blocked.test'] });
  // La categoria accesa con l'elenco già in mano: la scheda già aperta passa al blocco.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.riapplicaListaBloccati());
  await expect.poll(async () => (await schede(app)).some((u) => PAGINA_BLOCCATA.test(u) && u.includes('blocked.test')), { timeout: 8000 }).toBe(true);

  // Rinvio del server da un sito libero.
  rete.rimbalzo('sito.test', '/vai', 'http://blocked.test/prima');
  await shell.evaluate(() => window.filoShell.tabs.open('http://sito.test/vai'));
  await shell.waitForTimeout(2500);
  expect(await finestraCon(app, 'VISTA PRIMA'), 'il rinvio verso la categoria si ferma').toBeNull();

  // Indirizzo scritto che rimbalza dentro lo stesso sito, poi «Apri comunque».
  const prima = app.windows().filter((w) => PAGINA_BLOCCATA.test(w.url())).length;
  console.log('schede prima:', await schede(app));
  await shell.evaluate(() => window.filoShell.tabs.open('http://blocked.test/casa'));
  await expect.poll(() => app.windows().filter((w) => PAGINA_BLOCCATA.test(w.url())).length, { timeout: 8000 }).toBeGreaterThan(prima);
  expect(await finestraCon(app, 'CASINO VERO')).toBeNull();
  const pagine = app.windows().filter((w) => PAGINA_BLOCCATA.test(w.url()));
  console.log('pagine bloccate:', pagine.map((w) => w.url()));
  await pagine[pagine.length - 1].click('#err-retry');
  await expect.poll(async () => !!(await finestraCon(app, 'CASINO VERO')), { timeout: 10_000 }).toBe(true);
});

test('#985: «Apri comunque» su una pagina giudicata dal modello la lascia aperta, senza ricoprirla', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await categorie(app, shell, VIOLENZA);
  await modelloPagine(app, ['tracker.test'], 200);
  rete.pagina('tracker.test', '/', '<h1>APERTA DA TE</h1><a id="l" href="/due">due</a>');
  rete.pagina('tracker.test', '/due', '<h1>SECONDA PAGINA</h1>');
  await apri(app, shell, 'http://tracker.test/');
  await expect.poll(async () => (await schede(app)).some((u) => PAGINA_BLOCCATA.test(u) && u.includes('tracker.test')), { timeout: 10_000 }).toBe(true);
  const bloccata = app.windows().find((w) => PAGINA_BLOCCATA.test(w.url()));
  await bloccata.click('#err-retry');
  await expect.poll(async () => !!(await finestraCon(app, 'APERTA DA TE')), { timeout: 10_000 }).toBe(true);
  await shell.waitForTimeout(2000);
  expect(await finestraCon(app, 'APERTA DA TE'), 'resta aperta').not.toBeNull();
  const pagina = await finestraCon(app, 'APERTA DA TE');
  await pagina.click('#l');
  await expect.poll(async () => !!(await finestraCon(app, 'SECONDA PAGINA')), { timeout: 8000 }).toBe(true);
});
