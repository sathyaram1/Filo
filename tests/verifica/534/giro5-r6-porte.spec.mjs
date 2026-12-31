import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi, modelloFinto } from '../../helpers/chatFinta.mjs';
import { confirmText, clickConfirm, CONFIRM_HOST } from '../../helpers/confirm.mjs';

const esegui = (app, a) => app.evaluate((_e, x) => globalThis.SN_EXECUTE_FILO_ACTION(x, {}), a);
const PAG = '<!doctype html><title>Gruppo cena</title><h1>Gruppo cena</h1><p>Anna: ciao a tutti</p>';
const colore = (p) => p.evaluate(() => getComputedStyle(document.querySelector('h1')).color);

test('r6 a interruttore spento la chat non mette una scheda sotto osservazione', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await openTab(testServer.html(PAG));
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ schedeAperte: { leggere: false } }));
  await shell.evaluate(async () => {
    const s = await window.filoShell.tabs.snapshot();
    await window.filoShell.tabs.activate(s.tabs.find((t) => t.url.startsWith('filo://newtab')).id);
  });
  const page = await home(app);
  await modelloFinto(app, [
    { text: '', toolCalls: [{ id: 'o1', name: 'scheda', arguments: JSON.stringify({ azione: 'osserva', scheda: 2 }) }] },
    { text: 'Fatto osserva.' },
  ]);
  await chiedi(page, 'tieni d\'occhio la scheda 2');
  await page.locator(CONFIRM_HOST).waitFor({ state: 'attached', timeout: 15_000 }).catch(() => {});
  if (await page.locator(CONFIRM_HOST).count()) await clickConfirm(page, 'ok');
  await page.waitForTimeout(3000);
  expect(await app.evaluate(() => globalThis.SN_OSSERVA_MAIN.stato())).toEqual([]);
});

test('r6 a interruttore spento la chat non cambia lo stile di una scheda', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await home(app);
  const p = await openTab(testServer.html(PAG));
  const prima = await colore(p);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ schedeAperte: { leggere: false } }));
  await esegui(app, { type: 'STILE_PAGINA', regole: [{ selettore: 'h1', css: 'color: red' }] });
  await p.waitForTimeout(800);
  expect(await colore(p)).toBe(prima);
});

test('r6 le pagine dell\'account Google la chat non le traduce e non ne cambia lo stile', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await home(app);
  const p = await openTab(testServer.html(PAG));
  const prima = await colore(p);
  await app.evaluate(({ BrowserWindow }) => {
    for (const w of BrowserWindow.getAllWindows()) for (const t of (w._filoTabs ? w._filoTabs.tabs : [])) {
      if (!/^http/.test(String(t.url))) continue;
      t.view.webContents.getURL = () => 'https://myaccount.google.com/personal-info';
      t.url = 'https://myaccount.google.com/personal-info';
    }
  });
  expect((await esegui(app, { type: 'ELEMENTI_PAGINA', scheda: 2 })).executed).toBe(false);
  expect((await esegui(app, { type: 'TRADUCI_PAGINA' })).executed).toBe(false);
  await esegui(app, { type: 'STILE_PAGINA', regole: [{ selettore: 'h1', css: 'color: red' }] });
  await p.waitForTimeout(800);
  expect(await colore(p)).toBe(prima);
});

test('r7 nelle Preferenze Gmail e un suffisso come «co.uk» non si segnano come un sito fidato', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await home(app);
  const page = await openTab('filo://preferences/');
  const sez = page.locator('#sec-schede');
  for (const v of ['mail.google.com', 'co.uk', 'github.io']) {
    await sez.locator('#fidatiSitoNuovo').fill(v);
    await sez.locator('#fidatiSitoForm button').click();
    await page.waitForTimeout(700);
    const testo = await page.locator(CONFIRM_HOST).count() ? await confirmText(page) : '';
    if (testo) await clickConfirm(page, 'cancel');
    expect.soft(testo, v).not.toContain(`Quello che Filo legge su ${v} non conterà più come scritto da uno sconosciuto`);
  }
});
