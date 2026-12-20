// #2649 giro 1, rilievo 4: cambiato lo sfondo, «annulla» rimette quello di prima anche dopo un riavvio. La pulizia delle
// copie all'avvio (qui chiamata a mano) non deve buttare l'immagine che il registro dei cambi sa ancora rimettere.
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

const COPIE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'src', 'main', 'services', 'copieIcone.js');
const tokensSalvati = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).themeTokens || {});

async function foto(page, colore) {
  const b64 = await page.evaluate(async (c) => {
    const cv = new OffscreenCanvas(640, 400);
    const g = cv.getContext('2d');
    g.fillStyle = c; g.fillRect(0, 0, 640, 400);
    const blob = await cv.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(s);
  }, colore);
  return Buffer.from(b64, 'base64');
}

const visibile = async (app, rif) => {
  const casa = await home(app);
  return casa.evaluate(async (u) => { const im = new Image(); im.src = u; try { await im.decode(); } catch (_) { return 0; } return im.naturalWidth; }, rif);
};

test('r4 provate due immagini di seguito, «annulla» rimette la prima invece di togliere lo sfondo', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const prefs = await openTab('filo://preferences/preferences.html');
  const file = prefs.locator('#sfondoHomeFile');
  await file.setInputFiles({ name: 'mare.jpg', mimeType: 'image/jpeg', buffer: await foto(prefs, '#2b6cb0') });
  await expect.poll(async () => (await tokensSalvati(app))['home.sfondo'] || '', { timeout: 10_000 }).toMatch(/^filo:\/\/icone\//);
  const prima = (await tokensSalvati(app))['home.sfondo'];
  await file.setInputFiles({ name: 'bosco.jpg', mimeType: 'image/jpeg', buffer: await foto(prefs, '#2f855a') });
  await expect.poll(async () => (await tokensSalvati(app))['home.sfondo'], { timeout: 10_000 }).not.toBe(prima);
  await prefs.waitForTimeout(1000);
  const r = await app.evaluate(() => globalThis.SN_REGISTRO_CAMBI.annulla(null, { confermato: true }));
  expect(r && r.ok).toBe(true);
  await expect.poll(async () => (await tokensSalvati(app))['home.sfondo'], { timeout: 10_000 }).toBe(prima);
  expect(await visibile(app, prima)).toBe(640);
});

test('r4 cambiato lo sfondo, dopo la pulizia dell\'avvio «annulla» rimette l\'immagine di prima, visibile', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const prefs = await openTab('filo://preferences/preferences.html');
  const file = prefs.locator('#sfondoHomeFile');
  await file.setInputFiles({ name: 'mare.jpg', mimeType: 'image/jpeg', buffer: await foto(prefs, '#2b6cb0') });
  await expect.poll(async () => (await tokensSalvati(app))['home.sfondo'] || '', { timeout: 10_000 }).toMatch(/^filo:\/\/icone\//);
  const prima = (await tokensSalvati(app))['home.sfondo'];
  // Un altro cambio in mezzo: i due sfondi restano due cambi distinti, come a giorni di distanza.
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { theme: 'dark' } }));
  await prefs.waitForTimeout(500);
  await file.setInputFiles({ name: 'bosco.jpg', mimeType: 'image/jpeg', buffer: await foto(prefs, '#2f855a') });
  await expect.poll(async () => (await tokensSalvati(app))['home.sfondo'], { timeout: 10_000 }).not.toBe(prima);

  // Il riavvio: passata la grazia delle copie nuove, la pulizia di avvio butta quelle che nessuno usa.
  await prefs.waitForTimeout(1500);
  await app.evaluate(async (_e, f) => { await process.mainModule.require(f).pulisci(); }, COPIE);
  await prefs.waitForTimeout(1500);

  const r = await app.evaluate(() => globalThis.SN_REGISTRO_CAMBI.annulla(null, { confermato: true }));
  expect(r && r.ok).toBe(true);
  await expect.poll(async () => (await tokensSalvati(app))['home.sfondo'], { timeout: 10_000 }).toBe(prima);
  const casa = await home(app);
  const larga = await casa.evaluate(async (u) => { const im = new Image(); im.src = u; try { await im.decode(); } catch (_) { return 0; } return im.naturalWidth; }, prima);
  expect(larga).toBe(640);
});
