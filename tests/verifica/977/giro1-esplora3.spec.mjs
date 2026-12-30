// Terza esplorazione del giro 1 (#977): Ctrl+Y, il rifai da tastiera, doppioni di stampa, annulli incrociati.
import { test, expect } from '../../fixtures/electron.mjs';
import { giriMazzi, giriVisti } from '../../helpers/mazziFinti.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { mockScryfall, mazzo, chiedi, leggi, riga, un, manda } from './aiuti.mjs';

const dì = (k, v) => console.log(`>>> ${k}:`, typeof v === 'string' ? v : JSON.stringify(v));
const testo = async (b) => (await b.innerText()).replace(/\s+/g, ' ');
const carte = async (page, id) => (await leggi(page, id)).carte.map((c) => `${c.qty}${c.scryfall_id}[${c.tags}]`).join(' ');
const toast = (page) => page.locator('[class*=toast]').allInnerTexts();

async function pagina({ app, openTab }, extra) {
  await mockScryfall(app, extra);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  return page;
}

test('J rifai da tastiera', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await pagina({ app, openTab });
  await mazzo(page, 'Prova');
  await expect(riga(page, 'shock')).toBeVisible();
  const n = () => riga(page, 'shock').count();
  await riga(page, 'shock').click({ button: 'right' });
  await menuDi(page).scegli('Rimuovi');
  await page.waitForTimeout(600);
  const k = async (t) => { await page.keyboard.press(t); await page.waitForTimeout(700); return [t, await n(), await toast(page)]; };
  await page.evaluate(() => document.activeElement.blur());
  dì('J blur', [await k('Control+z'), await k('Control+Shift+z'), await k('Control+z'), await k('Control+y'), await k('Control+Shift+z')]);
  await page.focus('#chatInput');
  dì('J casella', [await k('Control+z'), await k('Control+y'), await k('Control+Shift+z'), await k('Control+z'), await k('Control+Shift+Z')]);
  // come nella prova C: dal tasto, poi da tastiera
  await giriMazzi(app, un('togli_carte', { carte: [{ nome: 'Lightning Bolt' }] }));
  await chiedi(page, 'togli bolt');
  const b = async () => riga(page, 'bolt').count();
  const t = page.locator('[data-annulla]').last();
  await t.click(); await page.waitForTimeout(500);
  await t.click(); await page.waitForTimeout(500);
  dì('J annulla e rifai dal tasto', await b());
  await k('Control+z'); dì('J poi ctrl+z', await b());
  await k('Control+Shift+z'); dì('J poi ctrl+shift+z', [await b(), await toast(page)]);
  await t.click(); await page.waitForTimeout(500); dì('J annullo dal tasto', await b());
  await k('Control+Shift+z'); dì('J rifaccio da tastiera', [await b(), await toast(page)]);
});

test('K due stampe della stessa carta', async ({ app, openTab }) => {
  const page = await pagina({ app, openTab }, [{ id: 'mountain-b', name: 'Mountain', cmc: 0, mana_cost: '', type_line: 'Basic Land — Mountain', colors: [], color_identity: ['R'], image_uris: {}, prices: {}, legalities: { commander: 'legal' }, scryfall_uri: '' }]);
  const id = await mazzo(page, 'Prova', { carte: [{ scryfall_id: 'mountain', qty: 3, tags: [] }, { scryfall_id: 'mountain-b', qty: 2, tags: [] }] });
  await giriMazzi(app, un('togli_carte', { carte: [{ nome: 'Mountain', quantita: 3 }, { nome: 'Mountain', quantita: 2 }] }));
  dì('K', await testo(await chiedi(page, 'togli tutte le montagne')));
  dì('K carte', await carte(page, id));
});

test('L annulli incrociati e modifica durante il turno', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await pagina({ app, openTab });
  const id = await mazzo(page, 'Prova', { raggruppamento: 'tag' });
  await giriMazzi(app, un('togli_carte', { carte: [{ nome: 'Mountain', quantita: 3 }] }));
  const uno = await chiedi(page, 'togli 3 montagne');
  await giriMazzi(app, un('togli_carte', { carte: [{ nome: 'Mountain', quantita: 7 }] }));
  await chiedi(page, 'togli le altre');
  await uno.locator('[data-annulla]').click();
  await page.waitForTimeout(600);
  dì('L annullo le prime 3 con le altre già via', [await carte(page, id), await testo(uno), await toast(page)]);
  await page.locator('[data-annulla]').last().click();
  await page.waitForTimeout(600);
  dì('L poi le 7', [await carte(page, id), await testo(uno), await toast(page)]);
  await uno.locator('[data-annulla]').click();
  await page.waitForTimeout(600);
  dì('L poi le 3', [await carte(page, id), await testo(uno), await toast(page)]);
  // il mouse durante il turno
  await giriMazzi(app, [{ ritardoMs: 2500, toolCalls: [{ name: 'togli_carte', arguments: { carte: [{ nome: 'Shock' }], finito: true } }] }]);
  await page.fill('#chatInput', 'togli shock');
  await page.press('#chatInput', 'Enter');
  await page.waitForTimeout(500);
  await riga(page, 'bolt').first().click({ button: 'right' });
  await menuDi(page).scegli('Rimuovi');
  await expect(page.locator('#chatWait')).toBeHidden({ timeout: 15_000 });
  await page.waitForTimeout(800);
  dì('L mouse durante', [await carte(page, id), await testo(page.locator('.dk-msg-bot').last()), await riga(page, 'bolt').count(), await riga(page, 'shock').count()]);
  // svuota la chat: ctrl+z vale ancora
  await manda(page, 'DECKS_CHAT_CLEAR', { deckId: id });
  await page.waitForTimeout(500);
  await page.focus('#chatInput');
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(600);
  dì('L ctrl+z a chat svuotata', [await carte(page, id), await toast(page)]);
  void giriVisti;
});

test('M esporta dal menu e tema scuro del dialogo', async ({ app, openTab }) => {
  const page = await pagina({ app, openTab });
  await mazzo(page, 'Prova');
  await page.click('#deckName');
  await page.locator('.dk-switcher .sn-select-option', { hasText: 'Esporta' }).click();
  await page.waitForTimeout(800);
  await page.evaluate(() => window.SN_PAGE_BOOTSTRAP.applyTheme('dark'));
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'tests/.shots/v977-M.png' });
  await page.locator('[data-io="file"]').click();
  await page.waitForTimeout(800);
  dì('M', await toast(page));
});
