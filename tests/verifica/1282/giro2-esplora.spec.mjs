// Esplorazione del giro 2 di #1282.
import { test, expect } from '../../helpers/reteFinta.mjs';
import { home as homeChat, modelloFinto, chiamateAlModello, ripristina, chiedi } from '../../helpers/chatFinta.mjs';

const HOME = 'filo://home/home.html';
const ORA = Date.parse('2026-11-20T10:00:00Z');
const voce = (id, url, ore) => ({ id, url, title: `Pagina ${id.toUpperCase()}`, favicon: '', thumbnail: '', savedAt: new Date(ORA - ore * 3600e3).toISOString() });
const scheda = (home, id) => home.locator(`#grid .sn-card[data-page-id="${id}"]`);
const stato = (app) => app.evaluate(async () => ({
  lista: (await globalThis.SN_SAVED_PAGES.list()).map((p) => p.id),
  tolte: (await globalThis.SN_SAVED_PAGES.listaTolte()).map((p) => p.id),
}));

async function semina(home, pagine, tolte = []) {
  await home.evaluate(async ({ p, t }) => {
    await chrome.storage.local.set({ savedPages: p, savedPagesTolte: t });
  }, { p: pagine, t: tolte });
  await home.reload();
  await home.waitForLoadState('domcontentloaded');
}

test('rimuovi su due schede in fretta: tutte e due fra le tolte, nessuna torna in lista', async ({ app, openTab }) => {
  const home = await openTab(HOME);
  await semina(home, [voce('a', 'https://a.example/', 1), voce('b', 'https://b.example/', 2), voce('c', 'https://c.example/', 3)]);
  await expect(home.locator('#grid .sn-card')).toHaveCount(3);
  await home.evaluate(() => {
    for (const id of ['a', 'b']) document.querySelector(`#grid .sn-card[data-page-id="${id}"] .sn-card-action`).click();
  });
  await expect.poll(async () => (await stato(app)).lista, { timeout: 5000 }).toEqual(['c']);
  await home.waitForTimeout(800);
  const s = await stato(app);
  expect(s.lista).toEqual(['c']);
  expect(s.tolte.sort()).toEqual(['a', 'b']);
});

test('rimozioni insieme dal processo principale: nessuna tolta persa', async ({ app }) => {
  const s = await app.evaluate(async () => {
    await globalThis.chrome.storage.local.set({ savedPages: [], savedPagesTolte: [] });
    const P = globalThis.SN_SAVED_PAGES;
    const a = await P.save({ url: 'https://a.example/', title: 'A' });
    const b = await P.save({ url: 'https://b.example/', title: 'B' });
    const c = await P.save({ url: 'https://c.example/', title: 'C' });
    await Promise.all([P.remove(a.id), P.remove(b.id), P.remove(c.id)]);
    return { lista: (await P.list()).map((p) => p.title), tolte: (await P.listaTolte()).map((p) => p.title).sort() };
  });
  expect(s).toEqual({ lista: [], tolte: ['A', 'B', 'C'] });
});

test('la vista delle tolte in un\'altra scheda si aggiorna quando si toglie altrove', async ({ app, openTab }) => {
  const la = await openTab(HOME);
  await semina(la, [voce('a', 'https://a.example/', 1), voce('b', 'https://b.example/', 2), voce('c', 'https://c.example/', 3)]);
  await scheda(la, 'a').locator('.sn-card-action').click();
  await la.locator('#openTolte').click();
  await expect(la.locator('#title')).toHaveText('Tolte di recente');
  await expect(la.locator('#grid .sn-card')).toHaveCount(1);
  // Tolta altrove (la chat, un'altra finestra): compare fra le tolte.
  await app.evaluate(async () => globalThis.SN_SAVED_PAGES.remove('b'));
  await expect(la.locator('#grid .sn-card')).toHaveCount(2, { timeout: 5000 });
  // Rimessa altrove: sparisce dalle tolte.
  await app.evaluate(async () => globalThis.SN_SAVED_PAGES.rimetti('a'));
  await expect(scheda(la, 'a')).toHaveCount(0, { timeout: 5000 });
  await app.evaluate(async () => globalThis.SN_SAVED_PAGES.rimetti('b'));
  await la.waitForTimeout(1000);
  console.log('VUOTA', await la.locator('#title').textContent(), await la.locator('#grid .sn-card').count(), await la.locator('#empty').isVisible());
  await la.screenshot({ path: 'tests/.shots/giro2-tolte-svuotate.png' });
  await expect(la.locator('#title')).toHaveText('Aperti per dopo');
});

test('chat: salvami per dopo un indirizzo non web non si salva', async ({ app }) => {
  test.setTimeout(60_000);
  await app.evaluate(async () => globalThis.chrome.storage.local.set({ savedPages: [], savedPagesTolte: [] }));
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'l1', name: 'SALVA_PER_DOPO', arguments: JSON.stringify({ url: 'javascript:alert(1)' }) }] },
      { text: 'Fatto 1.' },
      { toolCalls: [{ id: 'l2', name: 'SALVA_PER_DOPO', arguments: JSON.stringify({ url: 'file:///etc/passwd' }) }] },
      { text: 'Fatto 2.' },
      { toolCalls: [{ id: 'l3', name: 'SALVA_PER_DOPO', arguments: JSON.stringify({ url: 'filo://preferences/preferences.html' }) }] },
      { text: 'Fatto 3.' },
      { toolCalls: [{ id: 'l4', name: 'SALVA_PER_DOPO', arguments: JSON.stringify({ url: 'https://esempio.it/x', titolo: '<img src=x onerror=alert(1)>Titolo' }) }] },
      { text: 'Fatto 4.' },
    ]);
    const page = await homeChat(app);
    for (const [i, frase] of ['salvami per dopo javascript:alert(1)', 'salvami per dopo file:///etc/passwd', 'salvami per dopo le preferenze', 'salvami per dopo https://esempio.it/x'].entries()) {
      await chiedi(page, frase);
      await page.waitForTimeout(4000);
      console.log('BOLLE', i, JSON.stringify(await page.locator('.dash-bubble').allTextContents()).slice(-600));
    }
    const urls = await app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).map((p) => p.url));
    const chiamate = await chiamateAlModello(app);
    console.log('ESITI', JSON.stringify(chiamate.map((c) => (c || []).filter((m) => m.role === 'tool').map((m) => m.content)).flat()));
    expect(urls).toEqual(['https://esempio.it/x']);
    expect(await page.locator('img[src="x"]').count()).toBe(0);
    await page.screenshot({ path: 'tests/.shots/giro2-chat-salva.png' });
  } finally {
    await ripristina(app);
  }
});

test('chat: «togli le due ricette» con due strumenti nello stesso turno le toglie tutte e due e le tiene fra le tolte', async ({ app }) => {
  test.setTimeout(60_000);
  await app.evaluate(async () => globalThis.chrome.storage.local.set({
    savedPages: [
      { id: 'p1', url: 'https://cucina.example/carbonara', title: 'Ricetta carbonara', favicon: '', thumbnail: '', savedAt: '2026-10-03T10:00:00.000Z' },
      { id: 'p2', url: 'https://cucina.example/amatriciana', title: 'Ricetta amatriciana', favicon: '', thumbnail: '', savedAt: '2026-10-02T10:00:00.000Z' },
      { id: 'p3', url: 'https://altro.example/', title: 'Altro', favicon: '', thumbnail: '', savedAt: '2026-10-01T10:00:00.000Z' },
    ],
    savedPagesTolte: [],
  }));
  try {
    await modelloFinto(app, [
      { toolCalls: [
        { id: 't1', name: 'TOGLI_SALVATA', arguments: JSON.stringify({ id: 'p1' }) },
        { id: 't2', name: 'TOGLI_SALVATA', arguments: JSON.stringify({ id: 'p2' }) },
      ] },
      { text: 'Tolte.' },
    ]);
    const page = await homeChat(app);
    await chiedi(page, 'togli dalle salvate le due ricette');
    await page.waitForTimeout(5000);
    console.log('BOLLE2', JSON.stringify(await page.locator('.dash-bubble').allTextContents()).slice(-600));
    await page.screenshot({ path: 'tests/.shots/giro2-chat-due.png' });
    const s = await stato(app);
    expect(s.lista).toEqual(['p3']);
    expect(s.tolte.sort()).toEqual(['p1', 'p2']);
  } finally {
    await ripristina(app);
  }
});

test('l\'«Annulla» della chat dopo «Togli per sempre» non dice di riprovare', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await app.evaluate(async () => globalThis.chrome.storage.local.set({
    savedPages: [
      { id: 'p1', url: 'https://cucina.example/carbonara', title: 'Ricetta carbonara', favicon: '', thumbnail: '', savedAt: '2026-10-03T10:00:00.000Z' },
      { id: 'p3', url: 'https://altro.example/', title: 'Altro', favicon: '', thumbnail: '', savedAt: '2026-10-01T10:00:00.000Z' },
    ],
    savedPagesTolte: [],
  }));
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 't1', name: 'TOGLI_SALVATA', arguments: JSON.stringify({ id: 'p1' }) }] },
    ]);
    const page = await homeChat(app);
    await chiedi(page, 'togli la carbonara dalle salvate');
    const annulla = page.locator('.dash-action-btn', { hasText: 'Annulla' });
    await expect(annulla).toHaveCount(1, { timeout: 20_000 });
    await app.evaluate(async () => globalThis.SN_SAVED_PAGES.dimentica('p1'));
    await annulla.click();
    await page.waitForTimeout(1500);
    const testi = await page.locator('.dash-action-btn').allTextContents();
    console.log('DOPO-DIMENTICA', JSON.stringify(testi));
    await page.screenshot({ path: 'tests/.shots/giro2-annulla-dimenticata.png' });
    expect(testi.join(' ')).not.toMatch(/riprova/i);
  } finally {
    await ripristina(app);
  }
});

test('l\'«Annulla» dell\'avviso nella lista dopo che la pagina è già stata rimessa da un\'altra strada', async ({ app, openTab }) => {
  const qui = await openTab(HOME);
  await semina(qui, [voce('a', 'https://a.example/', 1), voce('b', 'https://b.example/', 2)]);
  await scheda(qui, 'a').locator('.sn-card-action').click();
  await expect(qui.locator('.home-annulla-btn')).toBeVisible();
  await app.evaluate(async () => globalThis.SN_SAVED_PAGES.rimetti('a'));
  await expect(scheda(qui, 'a')).toHaveCount(1, { timeout: 5000 });
  if (await qui.locator('.home-annulla-btn').count()) {
    await qui.locator('.home-annulla-btn').click();
    await qui.waitForTimeout(1000);
  }
  const toast = await qui.locator('.sn-toast, .home-annulla').allTextContents();
  console.log('TOAST-LISTA', JSON.stringify(toast));
  await qui.screenshot({ path: 'tests/.shots/giro2-annulla-lista.png' });
  expect(toast.join(' ')).not.toMatch(/riprova|non riuscit/i);
  expect((await stato(app)).lista).toEqual(['a', 'b']);
});

test('tolta e risalvata: fra le tolte non resta, o «Rimetti» dice che è già in lista', async ({ app, openTab }) => {
  const home = await openTab(HOME);
  await semina(home, [voce('z', 'https://z.example/', 5)]);
  await app.evaluate(async () => {
    const P = globalThis.SN_SAVED_PAGES;
    const a = await P.save({ url: 'https://a.example/', title: 'A' });
    await P.remove(a.id);
    await P.save({ url: 'https://a.example/', title: 'A' });
  });
  await home.reload();
  console.log('BOTTONE-TOLTE', await home.locator('#openTolte').isVisible());
  if (await home.locator('#openTolte').isVisible()) {
    await home.locator('#openTolte').click();
    const card = home.locator('#grid .sn-card');
    console.log('TOLTE-VISTE', await card.count(), JSON.stringify(await home.locator('#grid .sn-card-title').allTextContents()));
    await card.first().locator('.sn-card-action').click();
    await home.waitForTimeout(800);
    console.log('TOAST', JSON.stringify(await home.locator('.sn-toast').allTextContents()), await home.locator('#title').textContent());
    await home.screenshot({ path: 'tests/.shots/giro2-risalvata.png' });
  }
});

test('tolta, risalvata e ritolta: fra le tolte compare una volta sola', async ({ app, openTab }) => {
  const home = await openTab(HOME);
  await semina(home, []);
  await app.evaluate(async () => {
    const P = globalThis.SN_SAVED_PAGES;
    const a = await P.save({ url: 'https://a.example/', title: 'A' });
    await P.remove(a.id);
    const b = await P.save({ url: 'https://a.example/', title: 'A' });
    await P.remove(b.id);
  });
  await home.reload();
  await home.locator('#openTolte').click();
  await expect(home.locator('#grid .sn-card')).toHaveCount(1);
});
