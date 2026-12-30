// Seconda esplorazione del giro 1 (#977): due schede, tasti, trascinamento, menu del file, bottoni di mazzi spariti.
import { test, expect } from '../../fixtures/electron.mjs';
import { giriMazzi, giriVisti } from '../../helpers/mazziFinti.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { confirmText, clickConfirm } from '../../helpers/confirm.mjs';
import { mockScryfall, mazzo, chiedi, leggi, riga, un, apri, manda } from './aiuti.mjs';

const dì = (k, v) => console.log(`>>> ${k}:`, typeof v === 'string' ? v : JSON.stringify(v));
const testo = async (b) => (await b.innerText()).replace(/\s+/g, ' ');
const carte = async (page, id) => (await leggi(page, id)).carte.map((c) => `${c.qty}${c.scryfall_id}[${c.tags}]`).join(' ');
const toast = (page) => page.locator('[class*=toast]').allInnerTexts();

async function pagina({ app, openTab }) {
  await mockScryfall(app);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  return page;
}

test('C tasti', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await pagina({ app, openTab });
  const id = await mazzo(page, 'Prova');
  await giriMazzi(app, un('togli_carte', { carte: [{ nome: 'Shock' }] }));
  await chiedi(page, 'togli shock');
  dì('C fuoco dopo la risposta', await page.evaluate(() => document.activeElement.id));
  dì('C evidenziate (sfuma)', await page.locator('.dk-toccata').count());
  await page.locator('[data-annulla]').dblclick();
  await page.waitForTimeout(800);
  dì('C doppio clic su Annulla', [await riga(page, 'shock').count(), await page.locator('[data-annulla]').allInnerTexts()]);
  if (!(await riga(page, 'shock').count())) { await page.locator('[data-annulla]').click(); await page.waitForTimeout(500); }
  await page.locator('[data-annulla]').click(); await page.waitForTimeout(500);
  await page.fill('#chatInput', '');
  await page.focus('#chatInput');
  await page.keyboard.type('ciao');
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(500);
  dì('C ctrl+z con testo', [await page.inputValue('#chatInput'), await riga(page, 'shock').count()]);
  await page.fill('#chatInput', '');
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(700);
  dì('C ctrl+z senza fuoco', [await riga(page, 'shock').count(), page.url(), await toast(page)]);
  await page.keyboard.press('Control+y');
  await page.waitForTimeout(700);
  dì('C ctrl+y', [await riga(page, 'shock').count(), page.url()]);
  await page.keyboard.press('Control+Shift+z');
  await page.waitForTimeout(700);
  dì('C ctrl+shift+z', [await riga(page, 'shock').count(), page.url()]);
  for (let i = 0; i < 4; i++) { await page.keyboard.press('Control+z'); await page.waitForTimeout(400); }
  dì('C 4 ctrl+z', [await carte(page, id), (await leggi(page, id)).commander, await toast(page)]);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(400);
  dì('C ctrl+z a vuoto', [page.url(), await toast(page)]);
  for (let i = 0; i < 4; i++) { await page.keyboard.press('Control+Shift+z'); await page.waitForTimeout(400); }
  dì('C 4 rifai', [await carte(page, id), (await leggi(page, id)).commander]);
});

test('C2 trascinamento nella casella', async ({ app, openTab }) => {
  const page = await pagina({ app, openTab });
  await mazzo(page, 'Prova');
  await expect(riga(page, 'bolt')).toBeVisible();
  await page.fill('#chatInput', 'togli ');
  await riga(page, 'bolt').dragTo(page.locator('#chatInput'));
  await page.waitForTimeout(300);
  dì('C2 casella', [await page.inputValue('#chatInput'), await page.evaluate(() => document.activeElement.id)]);
});

test('C3 due schede', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await pagina({ app, openTab });
  const id = await mazzo(page, 'Prova');
  const due = await openTab(`filo://decks/decks.html?b=1#/deck/${id}`);
  await due.waitForLoadState('load');
  await due.waitForTimeout(1500);
  dì('C3 due', [due.url(), await riga(due, 'shock').count()]);
  await giriMazzi(app, un('togli_carte', { carte: [{ nome: 'Shock' }] }));
  await chiedi(page, 'togli shock');
  await due.waitForTimeout(1000);
  dì('C3 seconda scheda', [await riga(due, 'shock').count(), await due.locator('[data-annulla]').allInnerTexts()]);
  await due.locator('[data-annulla]').click();
  await due.waitForTimeout(800);
  dì('C3 annullato di là, qui', [await riga(page, 'shock').count(), await page.locator('[data-annulla]').allInnerTexts()]);
});

test('G menu del file e trascinamento', async ({ app, openTab }) => {
  const cartella = cartellaTemporanea('filo-v977-');
  await app.evaluate((_e, d) => { process.env.FILO_DOWNLOAD_DIR = d; }, cartella);
  const page = await pagina({ app, openTab });
  const id = await mazzo(page, 'Prova');
  await giriMazzi(app, un('esporta_mazzo', { solo_testo: false }));
  const b = await chiedi(page, 'esportalo');
  await b.locator('.dk-file-apri').click({ button: 'right' });
  await page.waitForTimeout(600);
  dì('G menu file', await menuDi(page).vociScritte());
  await page.keyboard.press('Escape');
  dì('G hover', await b.locator('.dk-file-apri').getAttribute('data-tip') || await b.locator('.dk-file-apri').getAttribute('title'));
  await app.evaluate(({ webContents }) => { for (const w of webContents.getAllWebContents()) w.startDrag = (x) => { globalThis.__drag = x.file || x.files; }; });
  await b.locator('.dk-file').dispatchEvent('dragstart', { bubbles: true });
  await page.waitForTimeout(500);
  dì('G drag', await app.evaluate(() => globalThis.__drag || 'niente'));
  for (const tema of ['light', 'dark']) {
    await page.evaluate((t) => window.SN_PAGE_BOOTSTRAP.applyTheme(t), tema);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `tests/.shots/v977-G-${tema}.png` });
  }
  await page.evaluate(() => window.SN_PAGE_BOOTSTRAP.applyTheme('light'));
  await b.locator('[data-file-apri]').click();
  await page.waitForTimeout(1500);
  dì('G aperto', await app.evaluate(({ webContents }) => webContents.getAllWebContents().map((w) => w.getURL())));
  // rinominare il mazzo non cambia la lista
  await manda(page, 'DECKS_UPDATE', { deck: { ...(await leggi(page, id)), nome: 'Altro nome' } });
  await page.waitForTimeout(800);
  dì('G dopo rinomina', await testo(b));
});

test('H bottoni di mazzi che non ci sono più', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await pagina({ app, openTab });
  const id = await mazzo(page, 'Uno');
  await giriMazzi(app, un('duplica_mazzo', {}));
  const b = await chiedi(page, 'duplica');
  await b.locator('[data-annulla]').click();
  await page.waitForTimeout(700);
  dì('H bolla', await testo(b));
  await b.locator('[data-apri-mazzo]').click();
  await page.waitForTimeout(400);
  dì('H clic Apri', [page.url(), await toast(page)]);
  await mazzo(page, 'Vittima');
  await apri(page, id);
  await giriMazzi(app, [{ toolCalls: [{ name: 'elimina_mazzo', arguments: { mazzo: 'Vittima' } }] }, { text: '' }]);
  await page.fill('#chatInput', 'elimina vittima');
  await page.press('#chatInput', 'Enter');
  await page.waitForTimeout(2000);
  await clickConfirm(page, 'ok');
  await page.waitForTimeout(1000);
  dì('H dopo elimina', await testo(page.locator('.dk-msg-bot').last()));
  const e = page.locator('[data-elimina-mazzo]');
  dì('H tasto elimina ancora lì', await e.count());
  if (await e.count()) { await e.last().click(); await page.waitForTimeout(800); dì('H clic', [await confirmText(page), await toast(page), page.url()]); }
});

test('I il modello sbaglia il nome e si corregge', async ({ app, openTab }) => {
  const page = await pagina({ app, openTab });
  const id = await mazzo(page, 'Prova');
  await giriMazzi(app, [
    { toolCalls: [{ name: 'togli_carte', arguments: { carte: [{ nome: 'il ragno' }] } }] },
    { toolCalls: [{ name: 'togli_carte', arguments: { carte: [{ nome: 'Hatchery Spider' }], finito: true } }] },
  ]);
  dì('I', await testo(await chiedi(page, 'togli il ragno')));
  dì('I storia', JSON.stringify((await giriVisti(app))[1].slice(-2)).slice(0, 900));
  await giriMazzi(app, un('altro_mazzo', { carte: [{ nome: 'Shock' }], a: 'Non esiste', sposta: true }));
  dì('I altro mazzo inesistente', (await testo(await chiedi(page, 'sposta shock in boh'))).slice(0, 300));
  // tre azioni in fila su più turni, poi annulla la prima a parole
  await giriMazzi(app, un('cambia_tag', { carte: [{ nome: 'Solemn Simulacrum' }], aggiungi: ['Ramp'], togli: ['draw'] }));
  dì('I tag', await testo(await chiedi(page, 'solemn nel ramp non nel draw')));
  await giriMazzi(app, un('annulla_modifica', { quali: [2] }));
  dì('I annulla la 2', await testo(await chiedi(page, 'rimetti il ragno')));
  dì('I carte', await carte(page, id));
  dì('I contesto', (await giriVisti(app))[0][0].content.split('MODIFICHE DEL MAZZO')[1].slice(0, 500));
  await page.screenshot({ path: 'tests/.shots/v977-I.png' });
});
