// #3073 — Preferenze → «In prova»: la prova della riga del nome (#3069) ha la sua riga col comando di Avanzate;
// girarlo lì cambia il tasto destro e il comando di Avanzate, un cambio altrove la riallinea, il tasto destro porta
// all'impostazione, e senza prove aperte la sezione non c'è.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { home, modelloFinto, chiedi, ripristina } from './helpers/chatFinta.mjs';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), '.shots');
mkdirSync(SHOTS, { recursive: true });

const pronta = (page) => page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 10_000 });
const nomeSalvato = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).menuIcone?.nome);
const rigaDelNome = (page) => page.locator('#sec-in-prova .prova-riga[data-prova="riga-del-nome"]');
// La tendina disegnata da Filo accanto alla copia: è quella che l'utente usa.
const tendina = (riga) => riga.locator('.sn-select-button').first();

async function scegli(riga, testo) {
  await tendina(riga).click();
  await riga.locator('.sn-select-option', { hasText: testo }).first().click();
}

test('la sezione mostra la prova della riga del nome, e girare il comando lì cambia il tasto destro e Avanzate', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const pref = await openTab('filo://preferences/preferences.html');
  await pronta(pref);
  // Prima delle attese: su main (senza la sezione) è la foto del «prima».
  await pref.screenshot({ path: resolve(SHOTS, 'in-prova-3073.png') });
  const sezione = pref.locator('#sec-in-prova');
  await expect(sezione).toBeVisible();
  // In cima, prima del tema.
  const ordine = await pref.evaluate(() => [...document.querySelectorAll('main > section')].map((s) => s.id || s.querySelector('h2')?.textContent));
  expect(ordine[0]).toBe('sec-in-prova');
  const riga = rigaDelNome(pref);
  await expect(riga).toContainText('Nel tasto destro, la riga del nome c\'è sempre o solo quando passi su un\'icona?');
  await expect(riga.locator('select')).toHaveValue('sempre');
  // Lo stesso comando di Avanzate: le stesse scelte.
  const scelte = (sel) => pref.locator(sel).evaluate((s) => [...s.options].map((o) => [o.value, o.textContent]));
  expect(await riga.locator('select').evaluate((s) => [...s.options].map((o) => [o.value, o.textContent]))).toEqual(await scelte('#menuIconeNome'));
  await expect(riga).toHaveAttribute('title', /«sempre» e «solo al passaggio».*Di serie: «sempre»/);

  const t0 = Date.now();
  await scegli(riga, 'Solo al passaggio');
  await expect.poll(() => nomeSalvato(app)).toBe('passaggio');
  test.info().annotations.push({ type: 'tempo', description: `dal clic all'impostazione salvata: ${Date.now() - t0} ms` });
  await expect(pref.locator('#menuIconeNome')).toHaveValue('passaggio');
  await expect(pref.locator('#menuIconeNome').locator('xpath=..').locator('.sn-select-button')).toContainText('Solo al passaggio');

  // Il tasto destro su una pagina: a riposo la riga del nome non c'è più.
  const sito = await testServer.openReady(openTab, '<!doctype html><title>Pane</title><body style="padding:40px"><p id="p">Un paragrafo.</p></body>');
  const menu = menuDi(sito);
  await sito.locator('#p').click({ button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  const visibile = await menu.valuta(() => {
    const r = document.querySelector('.sn-menu:not(.sn-menu-sub) .sn-menu-nome');
    return !!r && r.getClientRects().length > 0;
  });
  expect(visibile).toBe(false);
  await sito.keyboard.press('Escape');
});

test('un cambio fatto altrove (Avanzate, la chat) riallinea la riga in prova', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const pref = await openTab('filo://preferences/preferences.html');
  await pronta(pref);
  const riga = rigaDelNome(pref);
  await expect(riga.locator('select')).toHaveValue('sempre');

  await pref.locator('#menuIconeNome').selectOption('passaggio');
  await expect(riga.locator('select')).toHaveValue('passaggio');
  await expect(tendina(riga)).toContainText('Solo al passaggio');
  await expect.poll(() => nomeSalvato(app)).toBe('passaggio');

  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ menuIcone: { nome: 'sempre' } }));
  await expect(riga.locator('select')).toHaveValue('sempre');
  await expect(tendina(riga)).toContainText('Sempre');
});

test('il tasto destro sulla riga porta all\'impostazione in Avanzate e la rimette di serie', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ menuIcone: { nome: 'passaggio' } }));
  const pref = await openTab('filo://preferences/preferences.html');
  await pronta(pref);
  const riga = rigaDelNome(pref);
  await expect(riga.locator('select')).toHaveValue('passaggio');

  await riga.locator('.prova-domanda').click({ button: 'right' });
  await expect(menuDi(pref).principale).toBeVisible({ timeout: 8_000 });
  for (const v of ['Vai all\'impostazione', 'Spiega la prova', 'Torna alla partenza']) expect(await menuDi(pref).haVoce(v), v).toBe(true);
  expect(await menuDi(pref).haVoce('Spiega cosa fa')).toBe(false);
  await pref.keyboard.press('Escape');
  await riga.locator('.prova-domanda').click({ button: 'right' });
  await menuDi(pref).scegli('Vai all\'impostazione');
  const avanzate = pref.locator('#menuIconeNome');
  await expect(avanzate).toBeFocused();
  await expect(avanzate.locator('xpath=..').locator('.sn-select-button')).toBeInViewport();
  await expect(avanzate).toHaveClass(/prova-cercata/);

  await pref.evaluate(() => window.scrollTo(0, 0));
  await riga.locator('.prova-domanda').click({ button: 'right' });
  await menuDi(pref).scegli('Torna alla partenza');
  await expect.poll(() => nomeSalvato(app)).toBe('sempre');
  await expect(riga.locator('select')).toHaveValue('sempre');
});

test('«Spiega la prova» chiede all\'Aiuto della prova, con le sue forme', async ({ openTab }) => {
  test.setTimeout(90_000);
  const pref = await openTab('filo://preferences/preferences.html');
  await pronta(pref);
  await rigaDelNome(pref).locator('.prova-domanda').click({ button: 'right' });
  await menuDi(pref).scegli('Spiega la prova');
  await expect(pref.locator('.sn-sidebar-msg-user').last()).toHaveText(/^Cos'è la prova «Nel tasto destro, la riga del nome.*«sempre» e «solo al passaggio»/, { timeout: 8_000 });
});

test('senza prove aperte la sezione non c\'è', async ({ app, openTab }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }));
  const pref = await openTab('filo://preferences/preferences.html');
  await pronta(pref);
  await expect(pref.locator('#sec-in-prova')).toBeVisible();
  await pref.screenshot({ path: resolve(SHOTS, 'in-prova-3073-scuro.png') });
  // Lo stesso disegno con l'elenco vuoto, e con una prova il cui comando la pagina non ha più.
  await pref.evaluate(() => window.SN_PREF_IN_PROVA.disegna([]));
  await expect(pref.locator('#sec-in-prova')).toBeHidden();
  await pref.evaluate(() => window.SN_PREF_IN_PROVA.disegna([{ id: 'x', domanda: 'x?', controllo: 'nonEsiste', forme: [], partenza: '', nata: '2026-12-01', feedback: 1 }]));
  await expect(pref.locator('#sec-in-prova')).toBeHidden();
  await pref.evaluate(() => window.SN_PREF_IN_PROVA.disegna());
  await expect(rigaDelNome(pref)).toBeVisible();
});

// La strada dalla chat: il modello apre l'indirizzo che la capacità gli dà, e la pagina arriva sulla sezione.
test('«cosa state provando?»: l\'indirizzo della capacità apre le Preferenze sulla sezione «In prova»', async ({ app }) => {
  test.setTimeout(60_000);
  const invoke = await app.evaluate(() => globalThis.SN_CAPABILITIES.get('in-prova').invoke);
  const url = (invoke.match(/filo:\/\/\S+#[\w-]+/) || [])[0];
  expect(url).toBe('filo://preferences/preferences.html#sec-in-prova');
  const page = await home(app);
  await modelloFinto(app, [
    { text: '', toolCalls: [{ id: 'p1', name: 'scheda', arguments: JSON.stringify({ azione: 'apri', url }) }] },
    { text: 'Eccole.' },
  ]);
  const t0 = Date.now();
  await chiedi(page, 'cosa state provando?');
  await expect.poll(() => app.windows().some((w) => { try { return w.url() === url; } catch (_) { return false; } }), { timeout: 10_000 }).toBe(true);
  const pref = app.windows().find((w) => { try { return w.url() === url; } catch (_) { return false; } });
  await pronta(pref);
  await expect(pref.locator('#sec-in-prova')).toBeInViewport();
  await expect(rigaDelNome(pref)).toBeInViewport();
  test.info().annotations.push({ type: 'tempo', description: `dalla domanda alla sezione visibile: ${Date.now() - t0} ms` });
  await ripristina(app);
});
