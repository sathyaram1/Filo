// #948.1: il microfono nella chat dei Mazzi, lo stesso componente della home (le sue regole: tests/voce-chat.spec.mjs).
// Microfono, trascrizione e modello finti; ascolto, inserimento e invio sono il codice di produzione.

import { test, expect } from './fixtures/electron.mjs';
import { giriMazzi, giriVisti } from './helpers/mazziFinti.mjs';

const DETTO = 'come sta il mazzo';

async function prepara(app, openTab, giri) {
  await app.evaluate(async (_e, detto) => {
    await globalThis.SN_STORAGE.updateSettings({ dictation: { autoSend: true, ripulisci: false } });
    globalThis.SN_PROVIDER_OPENROUTER.transcribe = async () => ({ text: ` ${detto} `, usage: { seconds: 1, costUsd: 0.00001 }, generationId: null });
  }, DETTO);
  await giriMazzi(app, giri);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  await page.click('#newDeck');
  await expect(page.locator('#screenBuilder')).toBeVisible();
  // Un tono: per chi ascolta è voce, spento è silenzio.
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const ac = new AudioContext();
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      gain.gain.value = 0.4;
      const dest = ac.createMediaStreamDestination();
      osc.connect(gain); gain.connect(dest); osc.start();
      try { await ac.resume(); } catch (_) {}
      window.__voce = gain;
      return dest.stream;
    };
  });
  return page;
}

const tasto = (page) => page.locator('#chatForm .sn-voce-btn');

async function parla(page) {
  await expect(tasto(page)).toHaveAttribute('data-stato', 'ascolta', { timeout: 5_000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { window.__voce.gain.value = 0; });
}

test('il microfono sta accanto alla casella: si parla e la richiesta parte come con Invio', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const page = await prepara(app, openTab, [{ text: 'Il mazzo è vuoto.' }]);
  await page.screenshot({ path: 'tests/.shots/decks-microfono-pronto-light.png' });
  const mic = tasto(page);
  await expect(mic).toBeVisible();
  const [campo, bottone, colonna] = [await page.locator('#chatInput').boundingBox(), await mic.boundingBox(), await page.locator('#colChat').boundingBox()];
  expect(bottone.x).toBeGreaterThanOrEqual(campo.x + campo.width);
  expect(bottone.x + bottone.width).toBeLessThanOrEqual(colonna.x + colonna.width);
  expect(Math.abs((bottone.y + bottone.height / 2) - (campo.y + campo.height / 2))).toBeLessThanOrEqual(2);
  await expect(mic).toHaveAttribute('title', /^Parla \(/);

  await mic.click();
  await parla(page);
  await expect(page.locator('#chatInput')).toHaveValue(DETTO, { timeout: 10_000 });
  await expect(mic).toHaveAttribute('data-stato', 'attesa');
  await page.screenshot({ path: 'tests/.shots/decks-microfono-attesa-light.png' });
  await expect(page.locator('.dk-msg-user')).toContainText(DETTO, { timeout: 8_000 });
  await expect(page.locator('.dk-msg-bot').last()).toContainText('Il mazzo è vuoto.', { timeout: 10_000 });
  await expect(page.locator('#chatInput')).toHaveValue('');
  await expect(mic).toHaveAttribute('data-stato', 'pronto');
  const giri = await giriVisti(app);
  expect(String(giri[0].at(-1).content)).toContain(DETTO);
});

test('detto mentre Filo risponde: aspetta la fine e poi parte; Esc col microfono acceso non ferma la risposta', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const page = await prepara(app, openTab, [{ ritardoMs: 12_000, text: 'Prima risposta.' }, { text: 'Seconda risposta.' }]);
  await page.fill('#chatInput', 'prima domanda');
  await page.press('#chatInput', 'Enter');
  await expect(page.locator('#chatStop')).toBeVisible();
  const mic = tasto(page);
  // Il tasto dell'attesa e il microfono stanno insieme nella riga senza coprirsi.
  const [ferma, bottone] = [await page.locator('#chatStop').boundingBox(), await mic.boundingBox()];
  expect(ferma.x + ferma.width).toBeLessThanOrEqual(bottone.x);

  await mic.click();
  await expect(mic).toHaveAttribute('data-stato', 'ascolta', { timeout: 5_000 });
  await page.evaluate(() => window.SN_PAGE_BOOTSTRAP.applyTheme('dark'));
  await page.screenshot({ path: 'tests/.shots/decks-microfono-ascolta-dark.png' });
  await page.locator('#chatInput').focus();
  await page.keyboard.press('Escape');
  await expect(mic).toHaveAttribute('data-stato', 'pronto', { timeout: 10_000 });
  await expect(page.locator('#chatStop')).toBeVisible();
  await page.fill('#chatInput', '');

  await mic.click();
  await parla(page);
  await expect(page.locator('.dk-msg-bot').first()).toContainText('Prima risposta.', { timeout: 20_000 });
  await expect(page.locator('.dk-msg-user').last()).toContainText(DETTO, { timeout: 10_000 });
  await expect(page.locator('.dk-msg-bot').last()).toContainText('Seconda risposta.', { timeout: 10_000 });
});

test('microfono negato: l\'avviso dice cosa fare e il tasto torna pronto', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const page = await prepara(app, openTab, [{ text: 'ok' }]);
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('Permission denied', 'NotAllowedError'); };
  });
  await tasto(page).click();
  await expect(page.locator('.sn-toast', { hasText: 'non ha il permesso di usare il microfono' })).toBeVisible({ timeout: 5_000 });
  await expect(tasto(page)).toHaveAttribute('data-stato', 'pronto');
});
