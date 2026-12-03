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
