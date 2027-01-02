// Gestione: il menu di riordino della lista (tasto destro o glifo sull'intestazione), #364, e il mittente senza prova
// (#595, #912) che si legge come un utente. L'origine sulle righe: tests/manage-origine.spec.mjs.

import { test, expect } from './fixtures/electron.mjs';

const URL = 'filo://manage/manage.html';

// Quattro feedback senza verdetto (scheda Ricevuti), con numero, priorità e origine distinti così i tre criteri di
// ordinamento danno tre ordini diversi e non ambigui.
const FBS = [
  { _id: 'A', seq: 10, subSeq: 0, priority: 3, name: 'Owner fb',  clientId: 'owner:me', senderProof: 'admin', createdAt: '2026-06-20T10:00:00Z' },
  { _id: 'B', seq: 30, subSeq: 0, priority: 1, name: 'User fb',   clientId: 'tester@example.com',  createdAt: '2026-06-22T10:00:00Z' },
  { _id: 'C', seq: 20, subSeq: 0, priority: 2, name: 'Claude fb', clientId: 'routine:nightly', senderProof: 'server', createdAt: '2026-06-21T10:00:00Z' },
  { _id: 'D', seq:  5, subSeq: 0, priority: 0, name: 'Filo fb',   clientId: 'auto:complaint',      createdAt: '2026-06-19T10:00:00Z' },
];

async function seed(page) {
  await page.waitForFunction(() => window.__mgTest && window.SN_FEEDBACK_THREAD && window.SN_MANAGE_REVIEW);
  await page.evaluate((fbs) => {
    window.__mgTest.setData(fbs);
    window.__mgTest.setTab('inbox');
  }, FBS);
  await expect(page.locator('.mg-item')).toHaveCount(4);
}

// Ordine dei #N attualmente mostrati in lista (DOM order).
async function numOrder(page) {
  return page.locator('.mg-item .mg-item-num').allTextContents();
}

test('il tasto destro sull’intestazione apre il menu di ordinamento', async ({ openTab }) => {
  const page = await openTab(URL);
  await page.waitForLoadState('domcontentloaded');
  await seed(page);

  // Nessun menu all'inizio.
  await expect(page.locator('.mg-ctxmenu')).toHaveCount(0);

  // Tasto destro sull'intestazione → menu con le 4 voci.
  await page.locator('#mgListHeadRow').click({ button: 'right' });
  await expect(page.locator('.mg-ctxmenu')).toBeVisible();
  await expect(page.locator('.mg-ctxmenu .sn-select-option')).toHaveCount(4);
  // La voce attiva (predefinito) è marcata col ✓.
  await expect(page.locator('.mg-ctxmenu .sn-select-option.sn-selected')).toHaveText(/Ordine predefinito/);
});

test('riordina per numero / priorità / origine dal menu, e ripristina il predefinito', async ({ openTab }) => {
  const page = await openTab(URL);
  await page.waitForLoadState('domcontentloaded');
  await seed(page);

  // Ordine predefinito (unlabeled → recenza DESC): B(22) C(21) A(20) D(19).
  expect(await numOrder(page)).toEqual(['#30', '#20', '#10', '#5']);

  // Apri col glifo ⇅ e scegli "Per numero" → #N decrescente: 30,20,10,5.
  await page.locator('#mgSortBtn').click();
  await page.locator('.mg-ctxmenu .sn-select-option', { hasText: 'Per numero' }).click();
  await expect(page.locator('.mg-ctxmenu')).toHaveCount(0);
  expect(await numOrder(page)).toEqual(['#30', '#20', '#10', '#5']);
  // Il glifo si evidenzia (ordinamento non predefinito attivo).
  await expect(page.locator('#mgSortBtn')).toHaveClass(/mg-sort-btn--active/);

  // "Per priorità" → 3,2,1,0 = A(#10) C(#20) B(#30) D(#5).
  await page.locator('#mgSortBtn').click();
  await page.locator('.mg-ctxmenu .sn-select-option', { hasText: 'Per priorità' }).click();
  expect(await numOrder(page)).toEqual(['#10', '#20', '#30', '#5']);

  // "Per origine" → Utenti (D di Filo, B), Tu (A), Routine (C), nell'ordine fisso di tutta la pagina.
  await page.locator('#mgSortBtn').click();
  await page.locator('.mg-ctxmenu .sn-select-option', { hasText: 'Per origine' }).click();
  expect(await numOrder(page)).toEqual(['#5', '#30', '#10', '#20']);

  // "Ordine predefinito" ripristina l'ordine di partenza e spegne il glifo.
  await page.locator('#mgSortBtn').click();
  await page.locator('.mg-ctxmenu .sn-select-option', { hasText: 'Ordine predefinito' }).click();
  expect(await numOrder(page)).toEqual(['#30', '#20', '#10', '#5']);
  await expect(page.locator('#mgSortBtn')).not.toHaveClass(/mg-sort-btn--active/);
});

// #595, #912: il clientId lo sceglie chi scrive. Un prefisso riservato senza la prova del mittente non vale come
// owner, sessione locale o routine: si vede come un utente qualunque e sta in un gruppo suo nel pannello del
// mittente, separato da chi ha la prova. Tolto il controllo, «Tu» e «Routine» tornano sulle card finte.
const FBS_PROVA = [
  { _id: 'VO', seq: 60, subSeq: 0, priority: 0, name: 'Owner vero',      clientId: 'owner:me', senderProof: 'admin', text: 'vero', createdAt: '2026-09-30T10:00:00Z' },
  { _id: 'FO', seq: 61, subSeq: 0, priority: 0, name: 'Owner finto',     clientId: 'owner:me', text: 'finto', createdAt: '2026-09-30T10:01:00Z' },
  { _id: 'FL', seq: 62, subSeq: 0, priority: 0, name: 'Locale finta',    clientId: 'local:claude', text: 'finto', createdAt: '2026-09-30T10:02:00Z' },
  { _id: 'FR', seq: 63, subSeq: 0, priority: 0, name: 'Routine finta',   clientId: 'routine:verifier', senderProof: 'utente', text: 'finto', createdAt: '2026-09-30T10:03:00Z' },
];

test('un prefisso riservato senza prova del mittente si legge come un utente qualunque', async ({ openTab }) => {
  const page = await openTab(URL);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.SN_FEEDBACK_THREAD && window.SN_MANAGE_REVIEW);
  await page.evaluate((fbs) => { window.__mgTest.setData(fbs); window.__mgTest.setTab('inbox'); }, FBS_PROVA);
  await expect(page.locator('.mg-item')).toHaveCount(4);

  const author = (id) => page.locator(`.mg-item[data-id="${id}"] .mg-item-author`);
  await expect(author('VO')).toHaveText('Tu');
  for (const id of ['FO', 'FL', 'FR']) {
    await expect(author(id)).toHaveText('Utenti');
    await expect(author(id)).toHaveAttribute('title', 'Scritto da: utente');
  }

  // Nel dettaglio la stessa origine e lo stesso autore, e la segnalazione è una bolla dell'utente.
  await page.locator('.mg-item[data-id="FO"]').click();
  const link = page.locator('#senderLink');
  await expect(link).toHaveText('Utenti');
  await expect(link).toHaveAttribute('title', 'Scritto da: utente');
  await expect(page.locator('.mg-bubble').first()).toHaveClass(/mg-bubble--user/);

  // Il pannello del mittente non mescola il finto col vero, anche se il clientId è identico.
  await link.click();
  await expect(page.locator('#senderFbList .mg-sender-item')).toHaveCount(1);
  await expect(page.locator('#senderFbList')).toContainText('#61');
  await expect(page.locator('#senderFbList')).not.toContainText('#60');

  await page.locator('.mg-item[data-id="FR"]').click();
  await expect(page.locator('#senderLink')).toHaveText('Utenti');
  await expect(page.locator('.mg-bubble').first()).toHaveClass(/mg-bubble--user/);
});
