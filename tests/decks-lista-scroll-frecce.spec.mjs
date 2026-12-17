// #1603: nella lista del mazzo un'aggiunta o una rimozione non riporta la lista in cima, e le frecce su e giù
// cambiano la carta selezionata (aprendola come il clic), saltano i gruppi chiusi e portano la riga in vista.

import { test, expect } from './fixtures/electron.mjs';
import { carteFinte, scryfallFinto, carteInCache, mazzoCon, CORPO_LISTA } from './helpers/mazzoGrande.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const CARTE = carteFinte(100);
const EXTRA = carteFinte(5, 'ex');
const IDS = Object.keys(CARTE);

async function apriMazzo(app, openTab, { conRisultati = false } = {}) {
  await scryfallFinto(app, { ...CARTE, ...EXTRA });
  await carteInCache(app, { ...CARTE, ...EXTRA });
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  const deckId = await mazzoCon(page, IDS);
  if (conRisultati) {
    // Una risposta di Filo con una lista di carte fuori dal mazzo: il + della riga è l'aggiunta «dalla ricerca».
    await page.evaluate(async ({ deckId, ids }) => {
      const { MSG } = window.SN_MSG;
      await chrome.runtime.sendMessage({ type: MSG.DECKS_CHAT_EDIT, deckId, clientId: 'seme', op: 'append', messages: [
        { who: 'user', text: 'cerca' }, { who: 'bot', turn: 't1', reply: 'Eccole.', cardIds: ids, query: 'q' },
      ] });
    }, { deckId, ids: Object.keys(EXTRA) });
    await page.evaluate(() => location.reload());
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('#deckList .dk-row')).toHaveCount(IDS.length, { timeout: 30_000 });
    await expect(page.locator('#chatLog [data-add]')).toHaveCount(Object.keys(EXTRA).length);
  }
  return page;
}

const scrollLista = (page) => page.locator(CORPO_LISTA).evaluate((el) => el.scrollTop);

test('aggiungere e togliere carte lascia la lista dove era, coi gruppi chiusi ancora chiusi', async ({ app, openTab }) => {
  const page = await apriMazzo(app, openTab, { conRisultati: true });
  const corpo = page.locator(CORPO_LISTA);
  // Un gruppo chiuso dall'utente resta chiuso dopo le modifiche.
  const chiuso = await page.locator('#deckList .dk-group-head').first().getAttribute('data-g');
  await page.locator('#deckList .dk-group-head').first().click();
  await expect(page.locator(`#deckList .dk-group[data-group="${chiuso}"] .dk-group-rows`)).toBeHidden();

  const metà = await corpo.evaluate((el) => { el.scrollTop = Math.round((el.scrollHeight - el.clientHeight) / 2); return el.scrollTop; });
  expect(metà).toBeGreaterThan(100);

  await page.locator('#chatLog [data-add]').first().click();
  await expect(page.locator('#deckCount')).toHaveText('101/100 carte');
  expect(Math.abs(await scrollLista(page) - metà)).toBeLessThanOrEqual(4);

  await page.locator('#chatLog [data-add]').nth(1).click();
  await expect(page.locator('#deckCount')).toHaveText('102/100 carte');
  expect(Math.abs(await scrollLista(page) - metà)).toBeLessThanOrEqual(4);

  // Rimozione dal tasto destro di una riga che si vede, a metà lista.
  const riga = await page.evaluate((sel) => {
    const box = document.querySelector(sel).getBoundingClientRect();
    const r = [...document.querySelectorAll('#deckList .dk-row')].find((x) => {
      const b = x.getBoundingClientRect();
      return b.height && b.top > box.top + 40 && b.bottom < box.bottom - 40;
    });
    return r.dataset.cardId;
  }, CORPO_LISTA);
  const prima = await scrollLista(page);
  await page.locator(`#deckList .dk-row[data-card-id="${riga}"]`).click({ button: 'right' });
  await menuDi(page).scegli('Rimuovi');
  await expect(page.locator('#deckCount')).toHaveText('101/100 carte');
  await expect(page.locator(`#deckList .dk-row[data-card-id="${riga}"]`)).toHaveCount(0);
  expect(Math.abs(await scrollLista(page) - prima)).toBeLessThanOrEqual(4);

  // Dal carosello: Invio aggiunge la carta dei risultati e toglie quella della lista.
  await page.locator('#chatLog .dk-cardlist .dk-row').nth(2).click();
  await expect(page.locator('#stateCarousel')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('#deckCount')).toHaveText('102/100 carte');
  expect(Math.abs(await scrollLista(page) - prima)).toBeLessThanOrEqual(4);
  const vista = await page.evaluate((sel) => {
    const box = document.querySelector(sel).getBoundingClientRect();
    return [...document.querySelectorAll('#deckList .dk-row')].find((x) => {
      const b = x.getBoundingClientRect();
      return b.height && b.top > box.top + 40 && b.bottom < box.bottom - 40;
    }).dataset.cardId;
  }, CORPO_LISTA);
  await page.locator(`#deckList .dk-row[data-card-id="${vista}"]`).click();
  await page.keyboard.press('Enter');
  await expect(page.locator('#deckCount')).toHaveText('101/100 carte');
  expect(Math.abs(await scrollLista(page) - prima)).toBeLessThanOrEqual(4);

  await expect(page.locator(`#deckList .dk-group[data-group="${chiuso}"] .dk-group-rows`)).toBeHidden();
});

test('le frecce cambiano la carta selezionata nella lista e portano la riga in vista', async ({ app, openTab }) => {
  const page = await apriMazzo(app, openTab);
  const righe = page.locator('#deckList .dk-row');
  const id = (i) => righe.nth(i).getAttribute('data-card-id');
  const mostrata = () => page.locator('#carouselImg').getAttribute('data-card-id');

  await righe.nth(0).click();
  await expect(page.locator('#stateCarousel')).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  const terza = await id(2);
  await expect.poll(mostrata).toBe(terza);
  await expect(righe.nth(2)).toHaveClass(/dk-carousel-current/);
  await expect(righe.nth(2)).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect.poll(mostrata).toBe(await id(1));

  // Molte righe più giù: la riga selezionata entra nel riquadro che scorre.
  for (let i = 0; i < 30; i += 1) await page.keyboard.press('ArrowDown');
  const lontana = await mostrata();
  const dentro = await page.evaluate(({ sel, cid }) => {
    const box = document.querySelector(sel).getBoundingClientRect();
    const r = document.querySelector(`#deckList .dk-row[data-card-id="${cid}"]`).getBoundingClientRect();
    return r.top >= box.top - 1 && r.bottom <= box.bottom + 1;
  }, { sel: CORPO_LISTA, cid: lontana });
  expect(dentro).toBe(true);
  expect(await scrollLista(page)).toBeGreaterThan(0);
  await page.screenshot({ path: 'tests/.shots/decks-lista-frecce.png' });

  // Il carosello tiene i suoi tasti: Esc lo chiude, come prima.
  await page.keyboard.press('Escape');
  await expect(page.locator('#stateCarousel')).toBeHidden();
});

test('con il fuoco su una riga le frecce aprono la carta dopo, saltando i gruppi chiusi', async ({ app, openTab }) => {
  const page = await apriMazzo(app, openTab);
  const gruppi = page.locator('#deckList .dk-group');
  // Si chiude il secondo gruppo: dall'ultima riga del primo, Freccia giù va alla prima del terzo.
  await gruppi.nth(1).locator('.dk-group-head').click();
  await expect(gruppi.nth(1).locator('.dk-group-rows')).toBeHidden();
  const ultimaDelPrimo = gruppi.nth(0).locator('.dk-row').last();
  await ultimaDelPrimo.focus();
  await expect(page.locator('#stateStats')).toBeVisible();
  await page.keyboard.press('ArrowDown');
  const primaDelTerzo = await gruppi.nth(2).locator('.dk-row').first().getAttribute('data-card-id');
  await expect(page.locator('#stateCarousel')).toBeVisible();
  await expect.poll(() => page.locator('#carouselImg').getAttribute('data-card-id')).toBe(primaDelTerzo);
  await expect(gruppi.nth(2).locator('.dk-row').first()).toBeFocused();

  // In un campo di testo le frecce restano del campo.
  await page.locator('#chatInput').focus();
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => page.locator('#carouselImg').getAttribute('data-card-id')).toBe(primaDelTerzo);
});
