// #977 giro 1, r4-r7: due stampe della stessa carta, un taglio parziale annullato tardi, il nome corretto, Ctrl+Y.
import { test, expect } from '../../fixtures/electron.mjs';
import { giriMazzi } from '../../helpers/mazziFinti.mjs';
import { mockScryfall, mazzo, chiedi, leggi, riga, un } from './aiuti.mjs';

const copie = async (page, id, carta) => ((await leggi(page, id)).carte.find((c) => c.scryfall_id === carta) || { qty: 0 }).qty;

async function pagina({ app, openTab }, extra) {
  await mockScryfall(app, extra);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  return page;
}

test('r4 «togli tutte le montagne» le toglie anche se sono di due edizioni', async ({ app, openTab }) => {
  const page = await pagina({ app, openTab }, [{ id: 'mountain-b', name: 'Mountain', cmc: 0, mana_cost: '', type_line: 'Basic Land — Mountain', colors: [], color_identity: ['R'], image_uris: {}, prices: {}, legalities: { commander: 'legal' }, scryfall_uri: '' }]);
  const id = await mazzo(page, 'Prova', { carte: [{ scryfall_id: 'mountain', qty: 3, tags: [] }, { scryfall_id: 'mountain-b', qty: 2, tags: [] }] });
  await giriMazzi(app, un('togli_carte', { carte: [{ nome: 'Mountain', quantita: 3 }, { nome: 'Mountain', quantita: 2 }] }));
  await chiedi(page, 'togli tutte le montagne');
  expect([await copie(page, id, 'mountain'), await copie(page, id, 'mountain-b')]).toEqual([0, 0]);
});

test('r5 annullare «togli 3 montagne» dopo aver tolto le altre ne rimette 3', async ({ app, openTab }) => {
  const page = await pagina({ app, openTab });
  const id = await mazzo(page, 'Prova');
  await giriMazzi(app, [...un('togli_carte', { carte: [{ nome: 'Mountain', quantita: 3 }] }), ...un('togli_carte', { carte: [{ nome: 'Mountain', quantita: 7 }] })]);
  await chiedi(page, 'togli 3 montagne');
  await chiedi(page, 'togli le altre');
  expect(await copie(page, id, 'mountain')).toBe(0);
  await page.locator('[data-annulla]').first().click();
  await page.waitForTimeout(800);
  console.log('>>> r5', await page.locator('[class*=toast]').allInnerTexts());
  expect(await copie(page, id, 'mountain')).toBe(3);
});

test('r6 una carta trovata al secondo tentativo non resta detta «non c\'è»', async ({ app, openTab }) => {
  const page = await pagina({ app, openTab });
  await mazzo(page, 'Prova');
  await giriMazzi(app, [
    { toolCalls: [{ name: 'togli_carte', arguments: { carte: [{ nome: 'il ragno' }] } }] },
    { toolCalls: [{ name: 'togli_carte', arguments: { carte: [{ nome: 'Hatchery Spider' }], finito: true } }] },
  ]);
  const b = await chiedi(page, 'togli il ragno');
  await expect(b).toContainText('Tolta dal mazzo: Hatchery Spider.');
  await expect(b).not.toContainText('Nel mazzo non c\'è');
});

test('r7 Ctrl+Y rifà come Ctrl+Maiusc+Z', async ({ app, openTab }) => {
  test.skip(process.platform === 'darwin', 'su Mac si rifà con Cmd+Maiusc+Z');
  const page = await pagina({ app, openTab });
  await mazzo(page, 'Prova');
  await giriMazzi(app, un('togli_carte', { carte: [{ nome: 'Shock' }] }));
  await chiedi(page, 'togli shock');
  await page.focus('#chatInput');
  await page.keyboard.press('Control+z');
  await expect(riga(page, 'shock')).toBeVisible();
  await page.keyboard.press('Control+y');
  await expect(riga(page, 'shock')).toHaveCount(0);
});
