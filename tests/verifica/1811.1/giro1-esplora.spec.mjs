// Esplorazione del verificatore su #1811.1: porte vicine ai cinque rilievi.

import { test, expect, schede, apri } from '../../helpers/reteFinta.mjs';

const PAGINA_BLOCCATA = /^filo:\/\/error\/error\.html\?.*code=blocked/;
const VIOLENZA = { categorie: ['violenza'], categorieElenchi: { violenza: '' }, categoriePagine: true };

async function categorie(app, shell, siteBlock) {
  await shell.evaluate((sb) => window.filoShell.message({ type: 'update_settings', settings: { security: { siteBlock: sb } } }), siteBlock);
  await shell.evaluate(() => new Promise((r) => setTimeout(r, 300)));
  await app.evaluate(() => { globalThis.SN_CATEGORIE_MAIN.perProve.liste({}); globalThis.SN_CATEGORIE_MAIN.perProve.svuota(); });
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

const pagine = async (app, on) => {
  await app.evaluate(async (_e, v) => {
    const s = globalThis.SN_STORAGE.getSettings();
    void s;
  }, on);
};
void pagine;

test('spento il riconoscimento, un popup verso il sito già giudicato bloccato si apre', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await categorie(app, shell, VIOLENZA);
  await modelloPagine(app, ['accorcia.test'], 300);
  const bersaglio = rete.pagina('accorcia.test', '/pop', '<h1>POPUP DOPO</h1>');
  const pagina = rete.pagina('sito.test', '/', `<button id="b" onclick="window.open('${bersaglio}')">film</button>`);
  await apri(app, shell, pagina);
  const sito = app.windows().find((w) => w.url().includes('sito.test'));
  await sito.click('#b');
  await expect.poll(() => app.windows().some((w) => PAGINA_BLOCCATA.test(w.url()) && w.url().includes('accorcia.test')), { timeout: 12_000 }).toBe(true);
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { siteBlock: { categoriePagine: false } } } }));
  await shell.waitForTimeout(800);
  await sito.click('#b');
  await expect.poll(async () => !!(await finestraCon(app, 'POPUP DOPO')), { timeout: 10_000 }).toBe(true);
});

test('spento e riacceso, il sito si giudica da capo e si ferma di nuovo', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await categorie(app, shell, VIOLENZA);
  await modelloPagine(app, ['tracker.test'], 300);
  await apri(app, shell, rete.pagina('tracker.test', '/a', '<h1>PRIMA</h1>'));
  await expect.poll(async () => (await schede(app)).some((u) => PAGINA_BLOCCATA.test(u) && u.includes('tracker.test')), { timeout: 12_000 }).toBe(true);
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { siteBlock: { categoriePagine: false } } } }));
  await expect.poll(async () => !!(await finestraCon(app, 'PRIMA')), { timeout: 10_000 }).toBe(true);
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { siteBlock: { categoriePagine: true } } } }));
  await shell.waitForTimeout(500);
  await apri(app, shell, rete.pagina('tracker.test', '/c', '<h1>TERZA</h1>'));
  await expect.poll(async () => (await schede(app)).some((u) => PAGINA_BLOCCATA.test(u) && u.includes('tracker.test/c')), { timeout: 12_000 }).toBe(true);
});

test('spento mentre il popup è coperto, il popup si scopre e si carica', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await categorie(app, shell, VIOLENZA);
  await modelloPagine(app, ['accorcia.test'], 3000);
  const bersaglio = rete.pagina('accorcia.test', '/pop', '<h1>POPUP SCOPERTO</h1>');
  const pagina = rete.pagina('sito.test', '/', `<button id="b" onclick="window.open('${bersaglio}')">film</button>`);
  await apri(app, shell, pagina);
  await app.windows().find((w) => w.url().includes('sito.test')).click('#b');
  await expect.poll(async () => !!(await finestraCon(app, 'Filo controlla questa pagina')), { timeout: 5000 }).toBe(true);
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { siteBlock: { categoriePagine: false } } } }));
  await expect.poll(async () => !!(await finestraCon(app, 'POPUP SCOPERTO')), { timeout: 10_000 }).toBe(true);
  expect(app.windows().some((w) => PAGINA_BLOCCATA.test(w.url()))).toBe(false);
});

test('dopo «Apri comunque» su un blog di piattaforma, un popup verso un altro blog della piattaforma si ferma', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await categorie(app, shell, VIOLENZA);
  await modelloPagine(app, ['uno.jimdofree.com', 'due.jimdofree.com'], 300);
  const due = rete.pagina('due.jimdofree.com', '/', '<h1>SECONDO SITO</h1>');
  await apri(app, shell, rete.pagina('uno.jimdofree.com', '/', `<h1>PRIMO SITO</h1><button id="p" onclick="window.open('${due}')">pop</button>`));
  let bloccata = null;
  await expect.poll(() => { bloccata = app.windows().find((w) => PAGINA_BLOCCATA.test(w.url()) && w.url().includes('uno.jimdofree.com')); return !!bloccata; }, { timeout: 12_000 }).toBe(true);
  await bloccata.click('#err-retry');
  let primo = null;
  await expect.poll(async () => { primo = await finestraCon(app, 'PRIMO SITO'); return !!primo; }, { timeout: 10_000 }).toBe(true);
  await primo.click('#p');
  await expect.poll(() => app.windows().some((w) => PAGINA_BLOCCATA.test(w.url()) && w.url().includes('due.jimdofree.com')), { timeout: 12_000 }).toBe(true);
  expect(await finestraCon(app, 'SECONDO SITO')).toBe(null);
});
