// Verifica #1282, giro 2: l'«Annulla» della chat su una pagina tolta per sempre (r1) e i doppioni fra le tolte (r2).
import { test, expect } from '../../helpers/reteFinta.mjs';
import { home as homeChat, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';

const HOME = 'filo://home/home.html';

test('r1 tolta a parole e poi tolta per sempre dalle «Tolte di recente»: l\'«Annulla» della chat non chiede di riprovare', async ({ app }) => {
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
    // «Togli per sempre» dalle tolte di recente.
    await app.evaluate(async () => globalThis.SN_SAVED_PAGES.dimentica('p1'));
    await annulla.click();
    await page.waitForTimeout(1500);
    // Riprovare non la riporta: il bottone deve dire che non c'è più, non «riprova».
    const testi = (await page.locator('.dash-action-btn').allTextContents()).join(' ');
    expect(testi).not.toMatch(/riprova/i);
  } finally {
    await ripristina(app);
  }
});

test('r2 tolta, risalvata e ritolta: fra le «Tolte di recente» la pagina compare una volta sola', async ({ app, openTab }) => {
  const home = await openTab(HOME);
  await home.evaluate(async () => chrome.storage.local.set({ savedPages: [], savedPagesTolte: [] }));
  await app.evaluate(async () => {
    const P = globalThis.SN_SAVED_PAGES;
    const a = await P.save({ url: 'https://a.example/', title: 'A' });
    await P.remove(a.id);
    const b = await P.save({ url: 'https://a.example/', title: 'A' });
    await P.remove(b.id);
  });
  await home.reload();
  await home.locator('#openTolte').click();
  await expect(home.locator('#title')).toHaveText('Tolte di recente');
  await expect(home.locator('#grid .sn-card')).toHaveCount(1);
});
