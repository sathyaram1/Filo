// Verifica #1811 giro 2, rilievo 1: spento «Riconosci anche i siti che nessun elenco conosce», un sito che il modello
// aveva giudicato di una categoria bloccata deve riaprirsi, senza aspettare un riavvio di Filo.
import { test, expect, schede, apri } from '../../helpers/reteFinta.mjs';

const PAGINA_BLOCCATA = /^filo:\/\/error\/error\.html\?.*code=blocked/;

const finestraCon = (app, testo) => Promise.all(app.windows().map(async (w) => {
  try { return (await w.evaluate((t) => !!document.body && document.body.innerText.includes(t), testo)) ? w : null; } catch (_) { return null; }
})).then((l) => l.find(Boolean) || null);

test('r1 spento il riconoscimento delle pagine, il sito giudicato dal modello si riapre', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { siteBlock: { categorie: ['violenza'], categorieElenchi: { violenza: '' }, categoriePagine: true } } } }));
  await shell.evaluate(() => new Promise((r) => setTimeout(r, 300)));
  await app.evaluate(() => {
    const Cat = globalThis.SN_CATEGORIE_MAIN;
    Cat.perProve.liste({});
    Cat.perProve.svuota();
    // Il modello sbaglia: giudica violento un sito qualunque.
    Cat.usaModello(async () => '{"categoria": "violenza"}');
  });
  await apri(app, shell, rete.pagina('tracker.test', '/', '<h1>SITO GIUSTO</h1>'));
  await expect.poll(async () => (await schede(app)).some((u) => PAGINA_BLOCCATA.test(u) && u.includes('tracker.test')), { timeout: 10_000 }).toBe(true);

  // L'utente vede il blocco sbagliato e spegne il riconoscimento delle pagine.
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { siteBlock: { categoriePagine: false } } } }));
  await expect.poll(() => app.evaluate(() => globalThis.SN_CATEGORIE_MAIN.stato().pagine), { timeout: 5000 }).toBe(false);
  await shell.evaluate((u) => window.filoShell.tabs.open(u), rete.pagina('tracker.test', '/altra', '<h1>ALTRA PAGINA GIUSTA</h1>'));
  await expect.poll(async () => !!(await finestraCon(app, 'ALTRA PAGINA GIUSTA')), { timeout: 8000 }).toBe(true);
});
