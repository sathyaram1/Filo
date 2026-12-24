// #2556 punto 5: «nascondi o togli sbiadiscono l'elemento», se no il contorno di dove agirebbe. Nella Cronologia AI la
// voce sbiadisce; negli altri elenchi di Filo passando su «Togli» non succede niente.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const segno = (menu) => menu.locator('.sn-menu-velo, .sn-menu-bersaglio');

test('r3 home: passare su «Togli il timer» fa vedere quale carta se ne andrebbe', async ({ openTab }) => {
  const page = await openTab('filo://newtab/');
  await page.evaluate(() => chrome.runtime.sendMessage({ type: 'filo_add_timer', label: 'Pasta', seconds: 600 }));
  const carta = page.locator('.dash-carta', { hasText: 'Pasta' });
  await expect(carta).toHaveCount(1);
  await carta.click({ button: 'right' });
  const menu = menuDi(page);
  await menu.locator('.sn-menu-griglia [aria-label*="Togli il timer"]').first().hover();
  await expect(segno(menu).first()).toBeVisible({ timeout: 2500 });
});

test('r3 Bacheca: passare su «Togli dall\'elenco» fa vedere quale segnalazione se ne andrebbe', async ({ app, openTab }) => {
  await app.evaluate(async () => {
    await globalThis.SN_SEGNALAZIONI_MIE.registra({ id: 'np', testo: 'Il tasto Salva non salva', stato: 'non_partita', creataIl: '2026-10-04T10:00:00Z' });
  });
  const page = await openTab('filo://board/board.html#segnalazioni');
  await page.locator('#bdMie .bd-mia-titolo').first().click({ button: 'right' });
  const menu = menuDi(page);
  await menu.locator('.sn-menu-griglia [aria-label*="Togli"]').first().hover();
  await expect(segno(menu).first()).toBeVisible({ timeout: 2500 });
});

test('r3 Scaricamenti: passare su «Rimuovi» fa vedere quale voce se ne andrebbe', async ({ app, openTab, testServer }) => {
  const sito = await testServer.openReady(openTab, '<!doctype html><body style="padding:40px"><a id="dl" download="nota.txt" href="data:text/plain,ciao">Scarica</a></body>');
  await sito.locator('#dl').click();
  const page = await openTab('filo://downloads/downloads.html');
  const riga = page.locator('.dl-item').first();
  await expect(riga).toBeVisible({ timeout: 15_000 });
  await riga.click({ button: 'right' });
  const menu = menuDi(page);
  await menu.locator('.sn-menu-griglia [aria-label*="Rimuovi"]').first().hover();
  await expect(segno(menu).first()).toBeVisible({ timeout: 2500 });
});
