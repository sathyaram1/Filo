// Verifica #2555.3 giro 1: le porte vicine a quelle della segnalazione, provate come le usa la persona (tastiera,
// linguetta, carta della home, barra laterale).
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { barraPage, comandaBarra, pannelloFermo, menuAperto } from '../../helpers/barra.mjs';
import { tastoDestro, aspettaMenu, scegli, apriEAspetta, schede } from '../../helpers/menuLinguetta.mjs';

const salvate = (app) => app.evaluate(async () => {
  const r = await globalThis.chrome.storage.local.get('savedPages');
  return (r.savedPages || []).map((p) => p.url);
});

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
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Sblocca e chiudi'));
  const m = await menuAperto(app);
  await m.keyboard.press('Escape').catch(() => {});
  await new Promise((r) => setTimeout(r, 300));
  return id;
}

test('linguetta bloccata: il tasto C che la riga promette sblocca e chiude la scheda', async ({ app, shell, testServer }) => {
  const id = await bloccata(app, shell, testServer);
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Sblocca e chiudi'));
  const menu = await menuAperto(app);
  const nome = await menu.evaluate(() => (document.querySelector('.cella[aria-label="Sblocca e chiudi"]') || {}).dataset?.nome || '');
  expect(nome).toBe('Sblocca e chiudi · la scheda · C');
  await menu.keyboard.press('c');
  await expect.poll(() => schede(app).then((s) => s.ids.includes(id)), { timeout: 8_000 }).toBe(false);
});

test('«Scheda bloccata» nell\'angolo: il tasto C sblocca e chiude', async ({ app, shell, avvisi, testServer }) => {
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

test('«Scheda bloccata» volato nella home: una X sola, «Sblocca e chiudi», e chiude la scheda', async ({ app, shell, testServer }) => {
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

test('barra laterale: D su «Salva per dopo» salva la pagina, N su «Nuova scheda» apre una scheda', async ({ app, openTab, testServer }) => {
  const pagina = await testServer.openReady(openTab, '<title>Da tenere</title><p>pagina</p>');
  const url = pagina.url();
  const barra = await barraPage(app);
  const apriMenu = async (idIcona, atteso) => {
    await comandaBarra(app, 'clic');
    await pannelloFermo(barra);
    await barra.locator(`#nav .ico[data-id="${idIcona}"]`).click({ button: 'right' });
    let menu = null;
    await expect.poll(async () => {
      menu = await menuAperto(app);
      return menu ? menu.evaluate(() => (document.querySelector('.griglia .cella') || {}).dataset?.nome || '') : '';
    }, { timeout: 5_000 }).toBe(atteso);
    return menu;
  };
  let menu = await apriMenu('saveForLater', 'Salva per dopo · D');
  await menu.keyboard.press('d');
  await expect.poll(() => salvate(app), { timeout: 10_000 }).toContain(url);

  const prima = (await schede(app)).ids.length;
  menu = await apriMenu('newTab', 'Nuova scheda · N');
  await menu.keyboard.press('n');
  await expect.poll(() => schede(app).then((s) => s.ids.length), { timeout: 8_000 }).toBe(prima + 1);
});
