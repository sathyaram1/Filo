// #2649 — un'immagine di sfondo per la home: scelta nelle Preferenze (o trascinata lì) o allegata in chat e chiesta a
// Filo; si vede dietro la home, si regola quanto si vede, si toglie. Gli assert guardano lo sfondo calcolato della home
// e che l'immagine arrivi davvero; le foto (tests/.shots/sfondo-home-*) mostrano Preferenze e home, chiaro e scuro.

import { join, dirname } from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from './helpers/chatFinta.mjs';
import { confirmText, clickConfirm } from './helpers/confirm.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const SHOTS = join(dirname(fileURLToPath(import.meta.url)), '.shots');
mkdirSync(SHOTS, { recursive: true });

const tokensSalvati = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).themeTokens || {});
const sfondoDellaHome = (page) => page.evaluate(() => getComputedStyle(document.documentElement, '::before').backgroundImage);
const setTokens = (shell, tokens) =>
  shell.evaluate((t) => window.filoShell.message({ type: 'update_settings', settings: { themeTokens: t } }), tokens);

// Un paesaggio finto: cielo, sole e prato, abbastanza grande da essere una foto.
async function paesaggio(page, { larghezza = 1600, altezza = 1000, tipo = 'image/jpeg' } = {}) {
  const b64 = await page.evaluate(async ([w, h, t]) => {
    const cv = new OffscreenCanvas(w, h);
    const g = cv.getContext('2d');
    const cielo = g.createLinearGradient(0, 0, 0, h);
    cielo.addColorStop(0, '#2b6cb0');
    cielo.addColorStop(0.6, '#f6ad55');
    cielo.addColorStop(1, '#2f855a');
    g.fillStyle = cielo;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#fefcbf';
    g.beginPath(); g.arc(w * 0.7, h * 0.35, h * 0.12, 0, Math.PI * 2); g.fill();
    const blob = await cv.convertToBlob({ type: t, quality: 0.9 });
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(s);
  }, [larghezza, altezza, tipo]);
  return Buffer.from(b64, 'base64');
}

// L'immagine dello sfondo è arrivata alla pagina: la si carica dall'indirizzo che la home usa.
const immagineCaricata = (page) => page.evaluate(async () => {
  const m = /url\("?(filo:\/\/icone\/[^")]+)"?\)/.exec(getComputedStyle(document.documentElement, '::before').backgroundImage);
  if (!m) return 0;
  const im = new Image();
  im.src = m[1];
  try { await im.decode(); } catch (_) { return 0; }
  return im.naturalWidth;
});

test('Preferenze: si sceglie un\'immagine, la home la mostra dietro la carta, e «Togli» la toglie', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const prefs = await openTab('filo://preferences/preferences.html');
  await prefs.locator('h1').first().screenshot({ path: join(SHOTS, 'sfondo-home-prefs-prima.png') }).catch(() => {});
  await prefs.screenshot({ path: join(SHOTS, 'sfondo-home-prefs-prima-pagina.png') });

  const sezione = prefs.locator('#sec-sfondo-home');
  await expect(sezione.locator('#sfondoHomeScegli')).toHaveText('Scegli un\'immagine');
  await expect(sezione.locator('#sfondoHomeTogli')).toBeHidden();
  await expect(sezione.locator('#sfondoHomeAnteprima')).toBeHidden();

  const foto = await paesaggio(prefs);
  await sezione.locator('#sfondoHomeFile').setInputFiles({ name: 'tramonto.jpg', mimeType: 'image/jpeg', buffer: foto });
  await expect(sezione.locator('#sfondoHomeAnteprima')).toBeVisible({ timeout: 10_000 });
  await expect(sezione.locator('#sfondoHomeTogli')).toBeVisible();
  await expect(sezione.locator('#sfondoHomeScegli')).toHaveText('Cambia immagine');
  await expect(sezione.locator('#sfondoHomeErrore')).toBeHidden();
  const rif = (await tokensSalvati(app))['home.sfondo'];
  expect(rif).toMatch(/^filo:\/\/icone\/[0-9a-f]{40}\.jpg$/);
  await sezione.screenshot({ path: join(SHOTS, 'sfondo-home-prefs.png') });

  const casa = await home(app);
  await expect.poll(() => sfondoDellaHome(casa)).toContain(rif);
  await expect.poll(() => immagineCaricata(casa)).toBe(1600);
  await casa.screenshot({ path: join(SHOTS, 'sfondo-home-chiaro.png') });

  // Quanto si vede: il token regola il velo della carta, live.
  await setTokens(shell, { 'home.sfondo': rif, 'home.sfondo.opacita': '0.9' });
  await expect.poll(() => casa.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--dash-sfondo-opacita').trim())).toBe('0.9');
  await casa.screenshot({ path: join(SHOTS, 'sfondo-home-chiaro-09.png') });
  await setTokens(shell, { 'home.sfondo': rif });
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { theme: 'dark' } }));
  await expect.poll(() => casa.evaluate(() => document.documentElement.dataset.snTheme)).toBe('dark');
  await expect.poll(() => sfondoDellaHome(casa)).toContain(rif);
  await casa.screenshot({ path: join(SHOTS, 'sfondo-home-scuro.png') });
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { theme: 'light' } }));

  await prefs.bringToFront();
  await sezione.locator('#sfondoHomeTogli').click();
  await expect(sezione.locator('#sfondoHomeAnteprima')).toBeHidden();
  await expect(sezione.locator('#sfondoHomeTogli')).toBeHidden();
  await expect.poll(async () => (await tokensSalvati(app))['home.sfondo']).toBeUndefined();
  await expect.poll(() => sfondoDellaHome(casa)).not.toContain('filo://icone');
});

test('Preferenze: un\'immagine trascinata sulla sezione diventa lo sfondo; un file che non è un\'immagine lo dice', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const prefs = await openTab('filo://preferences/preferences.html');
  const sezione = prefs.locator('#sec-sfondo-home');
  const png = (await paesaggio(prefs, { larghezza: 800, altezza: 500, tipo: 'image/png' })).toString('base64');
  await prefs.evaluate((b64) => {
    const bin = atob(b64);
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    const dt = new DataTransfer();
    dt.items.add(new File([u], 'prato.png', { type: 'image/png' }));
    const s = document.getElementById('sec-sfondo-home');
    s.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
    s.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, png);
  await expect(sezione.locator('#sfondoHomeAnteprima')).toBeVisible({ timeout: 10_000 });
  expect((await tokensSalvati(app))['home.sfondo']).toMatch(/^filo:\/\/icone\/[0-9a-f]{40}\.png$/);

  // Un file rotto col nome giusto: la frase dice cosa fare, lo sfondo resta quello di prima.
  const prima = (await tokensSalvati(app))['home.sfondo'];
  await sezione.locator('#sfondoHomeFile').setInputFiles({ name: 'rotta.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('non sono una foto') });
  await expect(sezione.locator('#sfondoHomeErrore')).toBeVisible({ timeout: 10_000 });
  await expect(sezione.locator('#sfondoHomeErrore')).toContainText('non si apre');
  expect((await tokensSalvati(app))['home.sfondo']).toBe(prima);

  // Il tasto destro sulla miniatura ha le azioni della sezione e la spiegazione, come le altre voci delle Preferenze.
  await prefs.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 10_000 });
  await sezione.locator('#sfondoHomeAnteprima').click({ button: 'right' });
  await expect(menuDi(prefs).principale).toBeVisible({ timeout: 8_000 });
  const voci = await menuDi(prefs).voci.evaluateAll((vs) => vs.map((v) => v.textContent.trim()));
  for (const v of ['Cambia immagine', 'Togli lo sfondo', 'Spiega cosa fa']) expect(voci).toContain(v);
  await menuDi(prefs).scegli('Togli lo sfondo');
  await expect.poll(async () => (await tokensSalvati(app))['home.sfondo']).toBeUndefined();
  await expect(sezione.locator('#sfondoHomeAnteprima')).toBeHidden();
});

// Foto vere, fatte da un canvas e incollate come dagli appunti (come in feedback-allegati-chat.spec.mjs).
async function incolla(page) {
  await page.evaluate(async () => {
    const cv = new OffscreenCanvas(640, 400);
    const g = cv.getContext('2d');
    const cielo = g.createLinearGradient(0, 0, 640, 400);
    cielo.addColorStop(0, '#553c9a');
    cielo.addColorStop(1, '#ed8936');
    g.fillStyle = cielo;
    g.fillRect(0, 0, 640, 400);
    const blob = await cv.convertToBlob({ type: 'image/png' });
    const dt = new DataTransfer();
    dt.items.add(new File([blob], 'viola.png', { type: 'image/png' }));
    document.getElementById('inputForm').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await expect(page.locator('#imgPreviews .dash-img-preview img')).toHaveCount(1, { timeout: 5000 });
}

test('chat: un\'immagine incollata e «mettila come sfondo» la mettono dietro la home; «togli lo sfondo» torna alla carta', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  // Senza immagine nella conversazione non si inventa niente: l'esito lo dice al modello e lo sfondo resta la carta.
  await modelloFinto(app, [
    { text: '', toolCalls: [{ id: 's0', name: 'IMPOSTA_ESTETICA', arguments: '{"token":"home.sfondo","valore":"1"}' }] },
    { text: 'Non ho trovato immagini: incollane una.' },
  ]);
  await chiedi(page, 'metti uno sfondo');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'incollane una' })).toBeVisible({ timeout: 15_000 });
  expect((await tokensSalvati(app))['home.sfondo']).toBeUndefined();
  await ripristina(app);

  await modelloFinto(app, [
    { text: 'Fatto, ecco il tuo sfondo.', toolCalls: [{ id: 's1', name: 'IMPOSTA_ESTETICA', arguments: '{"token":"home.sfondo","valore":"1"}' }] },
    // Dopo il sì la conversazione riprende da sola: è un giro del modello.
    { text: 'Messo.' },
  ]);
  await incolla(page);
  await chiedi(page, 'mettila come sfondo della home');
  // Un'immagine incollata può portare parole di altri: il cambio aspetta il sì dell'utente, nel riquadro di conferma.
  await expect.poll(() => confirmText(page), { timeout: 10_000 }).toContain('Mettere come sfondo della home l\'immagine');
  expect((await tokensSalvati(app))['home.sfondo']).toBeUndefined();
  await clickConfirm(page, 'ok');
  await expect.poll(async () => (await tokensSalvati(app))['home.sfondo'], { timeout: 10_000 }).toMatch(/^filo:\/\/icone\/[0-9a-f]{40}\.png$/);
  await expect.poll(() => sfondoDellaHome(page)).toContain('filo://icone/');
  await expect.poll(() => immagineCaricata(page)).toBe(640);
  // Il controllo sotto la risposta regola quanto si vede l'immagine, non un colore; uno solo, anche dopo la ripresa.
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Messo.' }).last()).toBeVisible({ timeout: 15_000 });
  const ritocco = page.locator('.sn-refine-trigger', { hasText: 'Quanto si vede l\'immagine di sfondo della home' });
  await expect(ritocco).toHaveCount(1);
  await expect(ritocco).toBeVisible();
  await page.screenshot({ path: join(SHOTS, 'sfondo-home-chat.png') });
  await ritocco.click();
  const cursore = page.locator('.sn-refine-panel input[type="range"]');
  await expect(cursore).toBeVisible();
  await cursore.fill('0.3');
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--dash-sfondo-opacita').trim())).toBe('0.3');
  await expect.poll(async () => (await tokensSalvati(app))['home.sfondo.opacita'], { timeout: 5000 }).toBe('0.3');
  await page.locator('.sn-refine-done').click();
  await ripristina(app);

  await modelloFinto(app, [
    { text: 'Tolto.', toolCalls: [{ id: 's2', name: 'IMPOSTA_ESTETICA', arguments: '{"token":"home.sfondo","valore":"predefinito"}' }] },
    { text: 'Tolto.' },
  ]);
  await chiedi(page, 'togli lo sfondo');
  // La conversazione ha ancora l'immagine incollata: anche togliere chiede il sì, e lo dice in parole sue.
  await expect.poll(() => confirmText(page), { timeout: 10_000 }).toContain('Togliere l\'immagine di sfondo della home');
  await clickConfirm(page, 'ok');
  await expect.poll(async () => (await tokensSalvati(app))['home.sfondo']).toBeUndefined();
  await expect.poll(() => sfondoDellaHome(page)).not.toContain('filo://icone');
  await ripristina(app);
});

test('l\'immagine della home non arriva ai siti: né nello stile né nelle variabili della pagina', async ({ shell, openTab, testServer }) => {
  await setTokens(shell, { 'home.sfondo': `filo://icone/${'a1'.repeat(20)}.jpg`, accent: '#1e90ff' });
  const page = await testServer.openReady(openTab, '<h1>pagina esterna</h1>');
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--sn-accent').trim())).toBe('#1e90ff');
  const stile = await page.evaluate(() => document.getElementById('sn-theme-tokens')?.textContent || '');
  expect(stile).not.toContain('icone');
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--sn-home-sfondo').trim())).toBe('');
  await setTokens(shell, {});
});
