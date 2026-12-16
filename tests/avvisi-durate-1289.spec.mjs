// #1289 — L'avviso della pagina Scaricamenti (e ogni altro avviso disegnato da una pagina) segue la durata delle
// Preferenze e resta col puntatore sopra; il campo della durata dice la proporzione, e in Avanzate conferme brevi e
// avvisi con un pulsante prendono una durata loro. Prima: l'avviso di Scaricamenti spariva dopo 1,8 s comunque.

import { test, expect } from './fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { menuDi } from './helpers/menuContestuale.mjs';

function shot(page, name) {
  try { mkdirSync('tests/.shots', { recursive: true }); } catch (_) {}
  return page.screenshot({ path: `tests/.shots/${name}.png` }).catch(() => {});
}

async function notifiche(shell, n) {
  await shell.evaluate((v) => window.filoShell.message({ type: 'update_settings', settings: { notifications: v } }), n);
}

async function scaricamentiVuoti(openTab) {
  const page = await openTab('filo://downloads/downloads.html');
  await page.waitForSelector('#clear');
  return page;
}

const avvisoScaricamenti = (page) => page.locator('#dl-flash[data-visto="1"]');

test('Scaricamenti: con la durata a 20 «Svuota elenco» lascia l’avviso, e col puntatore sopra resta', async ({ shell, openTab }) => {
  test.setTimeout(60_000);
  await notifiche(shell, { durationSec: 20 });
  const page = await scaricamentiVuoti(openTab);
  await page.waitForTimeout(300);
  await page.click('#clear');
  const avviso = avvisoScaricamenti(page);
  await expect(avviso).toHaveCount(1);
  await expect(avviso).toContainText('Nessun download concluso');
  await page.waitForTimeout(250);
  const b = await avviso.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
  await shot(page, 'avvisi-1289-scaricamenti-puntatore');
  await page.waitForTimeout(3000);
  await expect(avviso, 'dopo 3 s col puntatore sopra l’avviso c’è ancora').toHaveCount(1);
  await page.waitForTimeout(6000);
  await expect(avviso, 'e oltre la sua durata, finché il puntatore resta').toHaveCount(1);
  expect(await page.locator('#dl-flash').evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
  // Uscito il puntatore, se ne va da solo.
  await page.mouse.move(20, 20, { steps: 4 });
  await expect(avviso).toHaveCount(0, { timeout: 12_000 });
});

test('Scaricamenti: senza puntatore la conferma breve dura in proporzione, e la voce di Avanzate la sposta da sola', async ({ shell, openTab }) => {
  test.setTimeout(60_000);
  const page = await scaricamentiVuoti(openTab);
  const durata = (ms, pulsante) => page.evaluate(([m, p]) => window.SN_AVVISI.durata(m, { pulsante: p }), [ms, pulsante]);

  // Durata 10: la conferma breve (1,8 s di serie) ne dura 3,6.
  await notifiche(shell, { durationSec: 10, breviSec: null, pulsanteSec: null });
  await expect.poll(() => durata(1800, false)).toBe(3600);
  await page.click('#clear');
  await page.waitForTimeout(2500);
  await expect(avvisoScaricamenti(page), 'con 10 s la conferma resta oltre i suoi 1,8 s').toHaveCount(1);
  await expect(avvisoScaricamenti(page)).toHaveCount(0, { timeout: 4000 });
  // Durata 2: in proporzione scende a 0,72 s.
  await notifiche(shell, { durationSec: 2 });
  await expect.poll(() => durata(1800, false)).toBe(720);
  expect(await durata(7000, true)).toBe(2800);

  // Le conferme brevi a 6 s: solo loro cambiano.
  await notifiche(shell, { durationSec: 2, breviSec: 6 });
  await expect.poll(() => durata(1800, false)).toBe(6000);
  expect(await durata(7000, true), 'gli avvisi con un pulsante restano in proporzione').toBe(2800);
  expect(await durata(9000, false), 'gli avvisi normali restano in proporzione').toBe(3600);
  await page.mouse.move(20, 20);
  await page.click('#clear');
  await page.waitForTimeout(4000);
  await expect(avvisoScaricamenti(page), 'la conferma breve dura i suoi 6 s').toHaveCount(1);

  // Gli avvisi con un pulsante a 30 s: le conferme brevi restano a 6.
  await notifiche(shell, { durationSec: 2, breviSec: 6, pulsanteSec: 30 });
  await expect.poll(() => durata(7000, true)).toBe(30000);
  expect(await durata(1800, false)).toBe(6000);
  await notifiche(shell, { durationSec: 5, breviSec: null, pulsanteSec: null });
});

test('Editor: l’avviso con «Annulla» segue la sua durata di Avanzate, non quella degli altri', async ({ shell, openTab }) => {
  test.setTimeout(60_000);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await notifiche(shell, { durationSec: 60, breviSec: null, pulsanteSec: 1 });
  await expect.poll(() => page.evaluate(() => window.SN_AVVISI.durata(7000, { pulsante: true }))).toBe(1000);
  await page.click('#docSwitch');
  await page.click('#docNew');
  await page.click('#docSwitch');
  await expect(page.locator('.ed-doc-item')).toHaveCount(2);
  await page.locator('.ed-doc-item').nth(0).locator('.ed-doc-del').click();
  await page.mouse.move(5, 5);
  await expect(page.locator('.ed-toast.show')).toHaveCount(1);
  await expect(page.locator('.ed-toast'), 'con 1 s per gli avvisi con un pulsante se ne va subito, anche con la durata a 60').toHaveCount(0, { timeout: 3000 });
  await notifiche(shell, { durationSec: 5, breviSec: null, pulsanteSec: null });
});

test('Preferenze: il campo della durata dice quanto restano «Copiato» e «Annulla», e Avanzate li regola a parte', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const page = await openTab('filo://preferences/preferences.html');
  await page.waitForSelector('#notifDuration');
  const esempi = page.locator('#notifDurataEsempi');
  await page.fill('#notifDuration', '10');
  await page.locator('#notifDuration').dispatchEvent('change');
  await expect(esempi).toContainText('«Copiato» 4,4 s');
  await expect(esempi).toContainText('«Annulla» 14 s');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).notifications.durationSec)).toBe(10);
  await page.locator('#notifDuration').scrollIntoViewIfNeeded();
  await shot(page, 'avvisi-1289-preferenze-durata');

  // Avanzate: le conferme brevi a 2 s; in proporzione il campo mostra quanto varrebbero.
  await expect(page.locator('#notifBreviSec')).toHaveAttribute('placeholder', '4,4');
  await page.fill('#notifBreviSec', '2');
  await page.locator('#notifBreviSec').dispatchEvent('change');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).notifications.breviSec)).toBe(2);
  await expect(esempi).toContainText('«Copiato» 2 s');
  await expect(esempi).toContainText('«Annulla» 14 s');
  await page.fill('#notifPulsanteSec', '25');
  await page.locator('#notifPulsanteSec').dispatchEvent('change');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).notifications.pulsanteSec)).toBe(25);
  await expect(esempi).toContainText('«Annulla» 25 s');
  await page.locator('#sec-avvisi-tempi').scrollIntoViewIfNeeded();
  await shot(page, 'avvisi-1289-preferenze-avanzate');
  // Svuotato, torna in proporzione.
  await page.fill('#notifBreviSec', '');
  await page.locator('#notifBreviSec').dispatchEvent('change');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).notifications.breviSec)).toBe(null);
  await expect(esempi).toContainText('«Copiato» 4,4 s');
});

test('a parole: le conferme brevi e gli avvisi con un pulsante prendono una durata loro, e tornano in proporzione', async ({ app }) => {
  const chiedi = (chiave, valore) => app.evaluate((_e, [k, v]) =>
    globalThis.SN_EXECUTE_FILO_ACTION({ type: 'IMPOSTA_PREFERENZA', chiave: k, valore: v }), [chiave, valore]);
  const notif = () => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).notifications);
  const r = await chiedi('durata conferme brevi', '3 secondi');
  expect(r.output.etichetta).toBe('Conferme brevi → 3 s');
  expect((await notif()).breviSec).toBe(3);
  await chiedi('durata avvisi con pulsante', '20');
  expect((await notif()).pulsanteSec).toBe(20);
  const fuori = await chiedi('durata conferme brevi', '500');
  expect(fuori.output.error).toContain('120 secondi');
  await chiedi('durata conferme brevi', 'in proporzione');
  expect((await notif()).breviSec).toBe(null);
  expect((await notif()).pulsanteSec).toBe(20);
});

// #1877 — ogni pagina, non solo Scaricamenti: prima in Sicurezza «Salvato» spariva dopo 1,5 s qualunque durata. E le
// durate proprie di Avanzate arrivano all'angolo della finestra e ai siti.
const PAGE = `<!doctype html><html><body style="margin:0;padding:24px;font:16px sans-serif;height:100vh">
  <a id="link" href="https://example.com/articolo">Un collegamento di prova</a>
</body></html>`;
const notificheSalvate = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).notifications);

async function copiaUrl(page) {
  const menu = menuDi(page).locator('.sn-menu');
  for (let i = 0; i < 6; i++) {
    await page.locator('#link').click({ button: 'right', position: { x: 8, y: 8 } });
    // L'indirizzo si prende con Condividi (#3069.5).
    const voce = menu.locator('.sn-menu-griglia [data-sn-verbo="share"]');
    try {
      await voce.first().waitFor({ state: 'visible', timeout: 1500 });
      await voce.first().click();
      await expect(menu).toHaveCount(0);
      return;
    } catch (_) { await page.waitForTimeout(200); }
  }
  throw new Error('voce «Copia URL» non raggiungibile');
}

test('Sicurezza: con la durata a 20 «Salvato» resta oltre i suoi 1,5 s, e le conferme brevi di Avanzate lo accorciano', async ({ shell, openTab }) => {
  test.setTimeout(60_000);
  await notifiche(shell, { durationSec: 20, breviSec: null, pulsanteSec: null });
  const page = await openTab('filo://security/security.html');
  await page.waitForSelector('#fp-mode-privacy', { state: 'attached' });
  await page.waitForTimeout(800);
  const scelta = (await page.locator('#fp-mode-privacy').isChecked()) ? '#fp-mode-default' : '#fp-mode-privacy';
  await page.locator(scelta).scrollIntoViewIfNeeded();
  await page.locator(scelta).check({ force: true });
  const hint = page.locator('#savedHint');
  await expect(hint).toHaveClass(/sn-show/);
  await page.waitForTimeout(3000);
  await expect(hint, 'con 20 s di durata «Salvato» c’è ancora dopo 3 s').toHaveClass(/sn-show/);

  // Con le conferme brevi a 1 s se ne va subito.
  await notifiche(shell, { durationSec: 20, breviSec: 1, pulsanteSec: null });
  await expect.poll(() => page.evaluate(() => window.SN_AVVISI.durata(1500))).toBe(1000);
  await page.locator(scelta === '#fp-mode-privacy' ? '#fp-mode-default' : '#fp-mode-privacy').check({ force: true });
  await expect(hint).toHaveClass(/sn-show/);
  await expect(hint).not.toHaveClass(/sn-show/, { timeout: 2500 });
  await notifiche(shell, { durationSec: 5, breviSec: null, pulsanteSec: null });
});

test('nell’angolo della finestra un avviso con un pulsante segue la sua durata di Avanzate, gli altri la loro', async ({ app, shell, avvisi, openTab, testServer }) => {
  test.setTimeout(60_000);
  await testServer.openReady(openTab, '<h1>Una pagina</h1>');
  await notifiche(shell, { durationSec: 60, breviSec: null, pulsanteSec: 1 });
  await expect.poll(async () => (await notificheSalvate(app)).pulsanteSec).toBe(1);
  await expect.poll(() => shell.evaluate(() => window.SN_AVVISI.durata(7000, { pulsante: true }))).toBe(1000);
  await shell.evaluate(() => window.filoNotify('Avviso con un pulsante', { actions: [{ label: 'Annulla', onClick() {} }] }));
  await shell.evaluate(() => window.filoNotify('Avviso semplice'));
  const vista = await avvisi();
  await vista.mouse.move(2, 2);
  await expect(vista.locator('.shell-notif-msg', { hasText: 'Avviso con un pulsante' })).toHaveCount(1);
  await expect(vista.locator('.shell-notif-msg', { hasText: 'Avviso con un pulsante' }), 'con 1 s per gli avvisi con un pulsante se ne va subito').toHaveCount(0, { timeout: 4000 });
  await expect(vista.locator('.shell-notif-msg', { hasText: 'Avviso semplice' }), 'l’avviso semplice resta coi suoi 60 s').toHaveCount(1);
  await notifiche(shell, { durationSec: 5, breviSec: null, pulsanteSec: null });
});

// #1877.2 — le Preferenze dicono «un avviso con «Annulla» 14 s» con la durata a 10: anche quello nell'angolo della finestra.
test('nell’angolo della finestra un avviso con un pulsante resta il tempo che le Preferenze promettono', async ({ shell, avvisi, openTab, testServer }) => {
  test.setTimeout(60_000);
  await testServer.openReady(openTab, '<h1>Una pagina</h1>');
  await notifiche(shell, { durationSec: 10, breviSec: null, pulsanteSec: null });
  const pref = await openTab('filo://preferences/preferences.html');
  await expect(pref.locator('#notifDurataEsempi')).toContainText('«Annulla» 14 s');
  await expect.poll(() => shell.evaluate(() => window.SN_AVVISI.durata(undefined, { pulsante: true }))).toBe(14000);
  await shell.evaluate(() => window.filoNotify('Scheda chiusa', { actions: [{ label: 'Annulla', onClick() {} }] }));
  const vista = await avvisi();
  await vista.mouse.move(2, 2);
  const avviso = vista.locator('.shell-notif-msg', { hasText: 'Scheda chiusa' });
  await expect(avviso).toHaveCount(1);
  await vista.waitForTimeout(11_500);
  await expect(avviso, 'non se ne va ai 10 s di un avviso semplice').toHaveCount(1);
  await expect(avviso).toHaveCount(0, { timeout: 6_000 });
  await notifiche(shell, { durationSec: 5, breviSec: null, pulsanteSec: null });
});

// #1877.3 — un avviso con «Annulla» mandato dal main con un tempo suo (la segnalazione automatica 8 s, il menu del sito
// 20 s) restava più del promesso: a durata 2 il menu del sito durava 8 s contro i 2,8 s scritti in Preferenze.
test('nell’angolo un avviso con «Annulla» che chiede un tempo suo resta quanto promettono le Preferenze', async ({ app, shell, avvisi, openTab, testServer }) => {
  test.setTimeout(60_000);
  await testServer.openReady(openTab, '<h1>Una pagina</h1>');
  await notifiche(shell, { durationSec: 2, breviSec: null, pulsanteSec: null });
  const pref = await openTab('filo://preferences/preferences.html');
  await expect(pref.locator('#notifDurataEsempi')).toContainText('«Annulla» 2,8 s');
  const t0 = Date.now();
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    w.webContents.send('shell:toast', { text: 'Su esempio.it il tasto destro apre il menu del sito.', opts: { durationSec: 20, key: 'menu-del-sito', tipo: 'menu_del_sito', actions: [{ label: 'Annulla', verbo: 'undo' }] } });
    w.webContents.send('shell:toast', { text: 'Avviso col tasto per un’altra pagina', opts: { durationSec: 20, actions: [{ label: 'Collega' }] } });
  });
  const vista = await avvisi();
  await vista.mouse.move(2, 2);
  const annulla = vista.locator('.shell-notif-msg', { hasText: 'menu del sito' });
  await expect(annulla).toHaveCount(1);
  await expect(annulla, 'via ai 2,8 s promessi, non agli 8 s chiesti').toHaveCount(0, { timeout: 6_000 });
  const durata = Date.now() - t0;
  expect(durata, 'non prima del promesso').toBeGreaterThan(2_500);
  await expect(vista.locator('.shell-notif-msg', { hasText: 'un’altra pagina' }), 'un altro pulsante tiene il suo tempo').toHaveCount(1);
  await notifiche(shell, { durationSec: 5, breviSec: null, pulsanteSec: null });
});

// #1877.3 — «Link copiato» sotto un codice QR chiedeva 1,8 s, «Colore copiato» 2,5 s: ogni conferma di copia di un sito
// (la pila che hanno anche la home e le pagine di Filo) dura il tempo promesso per «Copiato», qualunque tempo chieda.
test('nella home ogni conferma di copia dura quanto «Copiato» nelle Preferenze, anche se chiede un tempo suo', async ({ shell, openTab }) => {
  test.setTimeout(60_000);
  await notifiche(shell, { durationSec: 4, breviSec: null, pulsanteSec: null });
  const pref = await openTab('filo://preferences/preferences.html');
  await expect(pref.locator('#notifDurataEsempi')).toContainText('«Copiato» 1,8 s');
  const page = await openTab('filo://newtab/');
  await page.waitForFunction(() => !!(globalThis.SN_POPUP && globalThis.SN_AVVISI), null, { timeout: 8000 });
  await expect.poll(() => page.evaluate(() => globalThis.SN_AVVISI.durata(2200))).toBe(1760);
  await page.mouse.move(2, 2);
  await page.evaluate(() => globalThis.SN_POPUP.showToast('Colore copiato: #a0b1c2', { duration: 9000 }));
  const avviso = page.locator('.sn-toast', { hasText: 'Colore copiato' });
  await expect(avviso).toHaveCount(1);
  await expect(avviso, 'via a 1,8 s, non ai 7,2 s chiesti').toHaveCount(0, { timeout: 4_000 });
  await notifiche(shell, { durationSec: 5, breviSec: null, pulsanteSec: null });
});

test('dentro un sito la conferma «Copiato» segue la durata delle conferme brevi di Avanzate', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await testServer.openReady(openTab, PAGE);
  // In proporzione, con la durata a 1, «Copiato» durerebbe meno di mezzo secondo.
  await notifiche(shell, { durationSec: 1, breviSec: 6, pulsanteSec: null });
  await expect.poll(async () => (await notificheSalvate(app)).breviSec).toBe(6);
  await page.waitForTimeout(500);
  await page.mouse.move(2, 2);
  await copiaUrl(page);
  const avviso = page.locator('.sn-toast');
  await expect(avviso).toHaveCount(1);
  await page.mouse.move(2, 2);
  await page.waitForTimeout(3000);
  await expect(avviso, 'le conferme brevi a 6 s arrivano anche ai siti').toHaveCount(1);
  await notifiche(shell, { durationSec: 5, breviSec: null, pulsanteSec: null });
});
