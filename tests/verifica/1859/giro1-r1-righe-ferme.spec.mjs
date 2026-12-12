// Verifica #1859, giro 1, rilievo 1: aggiungendo o togliendo una carta in un gruppo sopra la parte che si vede, le
// righe che l'utente sta guardando restano ferme (oggi scivolano di una riga a ogni modifica).
import { test, expect } from '../../fixtures/electron.mjs';
import { carteFinte, scryfallFinto, carteInCache, mazzoCon, CORPO_LISTA } from '../../helpers/mazzoGrande.mjs';

const CARTE = carteFinte(100);
const EXTRA = carteFinte(3, 'ex');
const IDS = Object.keys(CARTE);

async function apri(app, openTab) {
  await scryfallFinto(app, { ...CARTE, ...EXTRA });
  await carteInCache(app, { ...CARTE, ...EXTRA });
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  const deckId = await mazzoCon(page, IDS);
  await page.evaluate(async ({ deckId, extra }) => {
    const { MSG } = window.SN_MSG;
    await chrome.runtime.sendMessage({ type: MSG.DECKS_CHAT_EDIT, deckId, clientId: 'seme', op: 'append', messages: [
      { who: 'user', text: 'cerca' }, { who: 'bot', turn: 't1', reply: 'Eccole.', cardIds: extra, query: 'q' },
    ] });
  }, { deckId, extra: Object.keys(EXTRA) });
  await page.evaluate(() => location.reload());
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#deckList .dk-row')).toHaveCount(IDS.length, { timeout: 30_000 });
  await expect(page.locator('#chatLog [data-add="ex-000"]')).toHaveCount(1, { timeout: 30_000 });
  return page;
}

const primaVisibile = (page) => page.evaluate((sel) => {
  const box = document.querySelector(sel).getBoundingClientRect();
  const r = [...document.querySelectorAll('#deckList .dk-row')].find((x) => {
    const b = x.getBoundingClientRect();
    return b.height && b.top >= box.top;
  });
  return { id: r.dataset.cardId, y: r.getBoundingClientRect().top - box.top };
}, CORPO_LISTA);

const rigaY = (page, id) => page.evaluate(({ sel, id }) => {
  const box = document.querySelector(sel).getBoundingClientRect();
  return document.querySelector(`#deckList .dk-row[data-card-id="${id}"]`).getBoundingClientRect().top - box.top;
}, { sel: CORPO_LISTA, id });

test('r1 aggiunta e rimozione in un gruppo sopra la vista: le righe che si vedono non si spostano', async ({ app, openTab }) => {
  const page = await apri(app, openTab);
  await page.locator(CORPO_LISTA).evaluate((el) => { el.scrollTop = Math.round((el.scrollHeight - el.clientHeight) * 0.7); });
  const prima = await primaVisibile(page);
  // ex-000 è una creatura: entra nel primo gruppo, sopra la parte che si vede.
  await page.locator('#chatLog [data-add="ex-000"]').click();
  await expect(page.locator('#deckCount')).toHaveText('101/100 carte');
  await page.screenshot({ path: 'tests/.shots/verifica-1859-r1-dopo-aggiunta.png' });
  expect(Math.abs(await rigaY(page, prima.id) - prima.y)).toBeLessThanOrEqual(4);

  // Lo stesso tasto la toglie: le righe guardate tornano dov'erano, senza scivolare.
  const ancora = await primaVisibile(page);
  await page.locator('#chatLog [data-add="ex-000"]').click();
  await expect(page.locator('#deckCount')).toHaveText('100/100 carte');
  expect(Math.abs(await rigaY(page, ancora.id) - ancora.y)).toBeLessThanOrEqual(4);
});
