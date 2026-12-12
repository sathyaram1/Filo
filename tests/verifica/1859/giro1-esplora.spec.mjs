// Verifica #1859, giro 1: lista del mazzo grande. Le righe che si vedono restano ferme dopo un'aggiunta sopra la
// vista, la pagina resta reattiva anche con una chat lunga e le statistiche aperte, le frecce partono dall'anteprima.
import { test, expect } from '../../fixtures/electron.mjs';
import { carteFinte, scryfallFinto, carteInCache, mazzoCon, CORPO_LISTA } from '../../helpers/mazzoGrande.mjs';

const CARTE = carteFinte(100);
const EXTRA = carteFinte(12, 'ex');
const IDS = Object.keys(CARTE);

async function apri(app, openTab, { messaggi = 0 } = {}) {
  await scryfallFinto(app, { ...CARTE, ...EXTRA });
  await carteInCache(app, { ...CARTE, ...EXTRA });
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  const deckId = await mazzoCon(page, IDS);
  const extra = Object.keys(EXTRA);
  await page.evaluate(async ({ deckId, extra, ids, messaggi }) => {
    const { MSG } = window.SN_MSG;
    const msgs = [];
    for (let i = 0; i < messaggi; i += 1) {
      msgs.push({ who: 'user', text: `domanda ${i}` });
      msgs.push({ who: 'bot', turn: `v${i}`, reply: `Risposta ${i} con qualche carta.`, cardIds: ids.slice((i * 7) % 90, (i * 7) % 90 + 8), query: `q${i}` });
    }
    msgs.push({ who: 'user', text: 'cerca' }, { who: 'bot', turn: 't1', reply: 'Eccole.', cardIds: extra, query: 'q' });
    await chrome.runtime.sendMessage({ type: MSG.DECKS_CHAT_EDIT, deckId, clientId: 'seme', op: 'append', messages: msgs });
  }, { deckId, extra, ids: IDS, messaggi });
  await page.evaluate(() => location.reload());
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#deckList .dk-row')).toHaveCount(IDS.length, { timeout: 30_000 });
  await expect(page.locator(`#chatLog [data-add="${extra[0]}"]`)).toHaveCount(1, { timeout: 30_000 });
  return page;
}

// La prima riga intera dentro il riquadro che scorre, con la sua distanza dal bordo alto.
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

test('aggiunta di una carta in un gruppo sopra la vista: le righe che si vedono non si spostano', async ({ app, openTab }) => {
  const page = await apri(app, openTab);
  await page.locator(CORPO_LISTA).evaluate((el) => { el.scrollTop = Math.round((el.scrollHeight - el.clientHeight) * 0.7); });
  const gruppo = await page.evaluate(() => [...document.querySelectorAll('#deckList .dk-group')].map((g) => g.dataset.group));
  const prima = await primaVisibile(page);
  // ex-000 è una creatura come mg-000, nel primo gruppo: sopra la vista.
  await page.locator('#chatLog [data-add="ex-000"]').click();
  await expect(page.locator('#deckCount')).toHaveText('101/100 carte');
  await expect(page.locator('#deckList .dk-row[data-card-id="ex-000"]')).toHaveCount(1);
  const dove = await page.evaluate(() => document.querySelector('#deckList .dk-row[data-card-id="ex-000"]').closest('.dk-group').dataset.group);
  expect(gruppo.indexOf(dove)).toBeLessThan(gruppo.length - 1);
  await page.screenshot({ path: 'tests/.shots/verifica-1859-dopo-aggiunta.png' });
  expect(Math.abs(await rigaY(page, prima.id) - prima.y)).toBeLessThanOrEqual(4);
});

test('chat lunga e statistiche aperte: dieci aggiunte di fila senza blocchi', async ({ app, openTab }) => {
  const page = await apri(app, openTab, { messaggi: 300 });
  await expect(page.locator('#stateStats')).toBeVisible();
  await page.evaluate(() => {
    window.__lunghi = [];
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lunghi.push(Math.round(e.duration)); })
      .observe({ type: 'longtask' });
  });
  const extra = Object.keys(EXTRA).slice(0, 10);
  const tempi = [];
  for (let i = 0; i < extra.length; i += 1) {
    const t0 = Date.now();
    await page.locator(`#chatLog [data-add="${extra[i]}"]`).click();
    await expect(page.locator('#deckCount')).toHaveText(`${101 + i}/100 carte`);
    tempi.push(Date.now() - t0);
  }
  await page.waitForTimeout(1000);
  const lunghi = await page.evaluate(() => window.__lunghi);
  console.log('tempi', JSON.stringify(tempi), 'task lunghi', JSON.stringify(lunghi));
  expect(Math.max(0, ...lunghi)).toBeLessThan(500);
  expect(Math.max(...tempi)).toBeLessThan(1500);
});

test('tre aggiunte cliccate in fretta entrano tutte', async ({ app, openTab }) => {
  const page = await apri(app, openTab);
  await page.evaluate(() => {
    for (const id of ['ex-001', 'ex-002', 'ex-003']) document.querySelector(`#chatLog [data-add="${id}"]`).click();
  });
  await page.waitForTimeout(2000);
  await expect(page.locator('#deckCount')).toHaveText('103/100 carte');
});

test('dall\'anteprima del passaggio col puntatore Freccia giù apre la riga dopo', async ({ app, openTab }) => {
  const page = await apri(app, openTab);
  const righe = page.locator('#deckList .dk-row');
  await righe.nth(4).hover();
  await expect(page.locator('#statePreview')).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#stateCarousel')).toBeVisible();
  await expect.poll(() => page.locator('#carouselImg').getAttribute('data-card-id')).toBe(await righe.nth(5).getAttribute('data-card-id'));
  await page.screenshot({ path: 'tests/.shots/verifica-1859-frecce.png' });
});
