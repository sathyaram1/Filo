// Verifica #2555.3 giro 1: le porte vicine a quelle della segnalazione, provate come le usa la persona.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { barraPage, comandaBarra, pannelloFermo, menuAperto } from '../../helpers/barra.mjs';
import { tastoDestro, aspettaMenu, scegli, apriEAspetta, schede } from '../../helpers/menuLinguetta.mjs';

async function homePage(app) {
  let page = null;
  await expect.poll(() => {
    page = app.windows().find((w) => { try { return w.url().startsWith('filo://newtab'); } catch (_) { return false; } });
    return !!page;
  }, { timeout: 10_000 }).toBe(true);
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 8_000 });
  return page;
}

async function bloccata(app, shell, testServer) {
  const id = await apriEAspetta(app, testServer.html('<title>Tenuta</title><p>tenuta'));
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Duplica'));
  await scegli(app, 'Blocca');
  await expect.poll(() => app.evaluate(({ BrowserWindow }, id) => {
    const t = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.tabs.find((x) => x.id === id);
    return !!(t && (t.bloccata || t.locked || t.pinnedLock));
  }, id), { timeout: 5_000 }).toBe(true);
  return id;
}

test('«Scheda bloccata» volato nella home: «Sblocca e chiudi» ha la X, una sola, e chiude la scheda', async ({ app, shell, testServer }) => {
  const home = await homePage(app);
  const homeId = (await schede(app)).activeId;
  const id = await bloccata(app, shell, testServer);
  await shell.locator(`.tab[data-id="${homeId}"]`).click();
  await expect.poll(() => schede(app).then((s) => s.activeId), { timeout: 5_000 }).toBe(homeId);
  await shell.locator(`.tab[data-id="${id}"]`).click({ button: 'middle' });
  const carta = home.locator('#accade > .dash-carta', { hasText: 'Scheda bloccata' });
  await expect(carta).toHaveCount(1, { timeout: 10_000 });
  await expect(home.locator('.dash-carta-in-volo')).toHaveCount(0, { timeout: 3_000 });
  await carta.click({ button: 'right' });
  const menu = menuDi(home);
  await expect(menu.principale).toBeVisible();
  const icone = await menu.locator('.sn-menu-griglia .sn-menu-row-btn').evaluateAll((bs) => bs.map((b) => ({
    label: b.getAttribute('aria-label'), verbo: b.dataset.snVerbo || '', svg: b.querySelector('svg') ? b.querySelector('svg').innerHTML : '',
  })));
  await home.screenshot({ path: 'tests/.shots/verifica-2555-3-home-bloccata.png' });
  const sblocca = icone.find((c) => c.label === 'Sblocca e chiudi');
  expect(sblocca, JSON.stringify(icone)).toBeTruthy();
  expect(sblocca.verbo).toBe('close');
  expect(new Set(icone.map((c) => c.svg)).size, JSON.stringify(icone.map((c) => c.label))).toBe(icone.length);
  await menu.locator('.sn-menu-griglia .sn-menu-row-btn[aria-label="Sblocca e chiudi"]').click();
  await expect.poll(() => schede(app).then((s) => s.ids.includes(id)), { timeout: 8_000 }).toBe(false);
});

test('«Scheda bloccata» nell\'angolo: il tasto C che la riga del nome promette sblocca e chiude', async ({ app, shell, avvisi, testServer }) => {
  const id = await bloccata(app, shell, testServer);
  await shell.locator(`.tab[data-id="${id}"]`).click({ button: 'middle' });
  const vista = await avvisi();
  const carta = vista.locator('.shell-notif.show', { hasText: 'Scheda bloccata' }).locator('.shell-notif-msg');
  await expect(carta).toBeVisible({ timeout: 8_000 });
  await carta.click({ button: 'right' });
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Sblocca e chiudi'));
  const menu = await menuAperto(app);
  await menu.keyboard.press('c');
  await expect.poll(() => schede(app).then((s) => s.ids.includes(id)), { timeout: 8_000 }).toBe(false);
});

test('barra laterale: il tasto N che la riga di «Nuova scheda» promette apre una scheda', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<p>pagina</p>');
  const barra = await barraPage(app);
  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  const prima = (await schede(app)).ids.length;
  await barra.locator('#nav .ico[data-id="newTab"]').click({ button: 'right' });
  let menu = null;
  await expect.poll(async () => {
    menu = await menuAperto(app);
    return menu ? menu.evaluate(() => (document.querySelector('.griglia .cella') || {}).dataset?.nome || '') : '';
  }, { timeout: 5_000 }).toBe('Nuova scheda · N');
  await menu.keyboard.press('n');
  await expect.poll(() => schede(app).then((s) => s.ids.length), { timeout: 8_000 }).toBe(prima + 1);
});
