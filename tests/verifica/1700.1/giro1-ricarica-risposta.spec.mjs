// Verifica #1700.1, giro 1 — la home ricaricata mentre Filo lavora, con la ricarica della scheda di Filo: foto e
// documento nei messaggi, uno strumento già eseguito, un seguito già letto, un'altra pagina di Filo e ritorno.

import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { newtabPage, configureModel, copione, lascia, quadratoPronto, ripristina } from '../../helpers/copione.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const PENSA = { pensa: ['Ci penso. '], trattieni: ['pensa'], testo: 'Prima risposta.' };
// Con una lettura accanto il timer non chiude il turno: il modello viene richiamato (#1130).
const TIMER = [
  { id: 'b1', name: 'TIMER', arguments: '{"secondi":120,"etichetta":"Pasta"}' },
  { id: 'b2', name: 'LEGGI_IMPOSTAZIONI', arguments: '{}' },
];

const bolle = (page) => page.evaluate(() => [...document.querySelectorAll('.dash-bubble-user, .dash-bubble-filo')]
  .filter((b) => !b.hidden).map((b) => `${b.classList.contains('dash-bubble-user') ? 'tu' : 'filo'}: ${b.textContent.trim()}`));
const archivio = (app) => app.evaluate(async () => {
  const [c] = await globalThis.SN_FILO_CHATS.list();
  const chat = c && await globalThis.SN_FILO_CHATS.get(c.id);
  return (chat ? chat.messages : []).map((m) => `${m.role}: ${m.text}${m.images ? ` [${m.images}]` : ''}`);
});
const timers = (app) => app.evaluate(async () => (await globalThis.SN_FILO_MEMORY.listTimers()).map((t) => t.label));
const chiamate = (app) => app.evaluate(() => globalThis.__messaggi.map((m) => JSON.stringify(m)));

async function ricarica(app, page) {
  await page.evaluate(() => { window.__vecchia = true; });
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().map((w) => w._filoTabs).find(Boolean);
    tm.reload(tm.activeId);
  });
  await page.waitForFunction(() => !window.__vecchia && document.readyState === 'complete', null, { timeout: 10_000 });
}
async function incollaFoto(page) {
  await page.evaluate(async () => {
    const cv = new OffscreenCanvas(16, 16);
    cv.getContext('2d').fillRect(0, 0, 16, 16);
    const dt = new DataTransfer();
    dt.items.add(new File([await cv.convertToBlob({ type: 'image/png' })], 'foto.png', { type: 'image/png' }));
    document.getElementById('inputForm').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await expect(page.locator('#imgPreviews .dash-img-preview img')).toHaveCount(1, { timeout: 5_000 });
}
async function manda(page, testo) {
  await page.locator('#input').fill(testo);
  await page.locator('#input').press('Enter');
}
async function pronta(app, shell, passi) {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await configureModel(app);
  await copione(app, passi);
  return page;
}

test('foto nella domanda e nel seguito col documento: ricaricata due volte, risposte al loro posto e allegati interi', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const doc = join(cartellaTemporanea('filo-1700-'), 'nota.txt');
  writeFileSync(doc, 'contenuto della nota');
  try {
    const page = await pronta(app, shell, [PENSA, { testo: 'Risposta al seguito.' }]);
    await incollaFoto(page);
    await manda(page, 'prima domanda');
    await expect(page.locator('.dash-activity-trama').first()).toContainText('Ci penso', { timeout: 8_000 });
    await incollaFoto(page);
    await page.evaluate((p) => addPendingFile(p), doc);
    await manda(page, 'guarda anche questi');
    await expect(page.locator('.dash-bubble-attesa')).toHaveCount(1);
    for (let i = 0; i < 2; i += 1) {
      await ricarica(app, page);
      await expect(page.locator('#stopBtn')).toBeVisible({ timeout: 10_000 });
      if (i === 0) {
        await expect(page.locator('#input')).toHaveValue('guarda anche questi', { timeout: 10_000 });
        expect(await page.evaluate(() => [pendingImages.length, pendingFiles.map((f) => f.percorso)])).toEqual([1, [doc]]);
        // Rimandato mentre Filo lavora ancora: torna in attesa, e un'altra ricarica lo riporta di nuovo.
        await page.locator('#input').press('Enter');
        await expect(page.locator('.dash-bubble-attesa')).toHaveCount(1);
      }
    }
    await expect(page.locator('#input')).toHaveValue('guarda anche questi', { timeout: 10_000 });
    expect(await page.evaluate(() => [pendingImages.length, pendingFiles.map((f) => f.percorso)])).toEqual([1, [doc]]);
    await page.locator('#input').press('Enter');
    await expect(page.locator('.dash-bubble-attesa')).toHaveCount(1);
    await lascia(app, 'pensa');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Risposta al seguito.' })).toBeVisible({ timeout: 15_000 });
    const viste = await bolle(page);
    expect(viste.map((b) => b.split('\n')[0].trim())).toEqual(['tu: prima domanda', 'filo: Prima risposta.', 'tu: guarda anche questi', 'filo: Risposta al seguito.']);
    const c = await chiamate(app);
    expect(c).toHaveLength(2);
    expect(c[1]).toContain('nota.txt');
    expect(c[1]).toContain('data:image/');
    expect(c[1]).toContain('Prima risposta.');
    expect((await archivio(app)).filter((m) => m.includes('guarda anche questi'))).toHaveLength(1);
    await page.screenshot({ path: 'tests/.shots/verifica-1700-1-foto.png' });
  } finally { await ripristina(app); }
});

test('ricaricata dopo che Filo ha già messo un timer, il timer resta uno e la risposta compare', async ({ app, shell }) => {
  test.setTimeout(60_000);
  try {
    const page = await pronta(app, shell, [{ strumenti: TIMER, testo: '' }, PENSA]);
    await manda(page, 'timer e poi racconta');
    await expect(page.locator('.dash-activity-trama').first()).toContainText('Ci penso', { timeout: 10_000 });
    expect(await timers(app)).toEqual(['Pasta']);
    await ricarica(app, page);
    await expect(page.locator('#stopBtn')).toBeVisible({ timeout: 10_000 });
    await lascia(app, 'pensa');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Prima risposta.' })).toHaveCount(1, { timeout: 10_000 });
    await expect(page.locator('#stopBtn')).toBeHidden();
    expect(await timers(app)).toEqual(['Pasta']);
    expect(await archivio(app)).toHaveLength(2);
    await page.screenshot({ path: 'tests/.shots/verifica-1700-1-timer.png' });
  } finally { await ripristina(app); }
});

test('timer messo, ricarica, poi il modello fallisce: errore con «Riprova», e il timer non raddoppia', async ({ app, shell }) => {
  test.setTimeout(60_000);
  try {
    const page = await pronta(app, shell, [{ strumenti: TIMER, testo: '' }, { ...PENSA, errore: 'guasto di prova' }, { testo: 'Adesso racconto.' }]);
    await manda(page, 'timer e poi racconta');
    await expect(page.locator('.dash-activity-trama').first()).toContainText('Ci penso', { timeout: 10_000 });
    await ricarica(app, page);
    await expect(page.locator('#stopBtn')).toBeVisible({ timeout: 10_000 });
    await lascia(app, 'pensa');
    await page.locator('.dash-bubble-filo button', { hasText: 'Riprova' }).click({ timeout: 10_000 });
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Adesso racconto.' })).toHaveCount(1, { timeout: 10_000 });
    expect(await timers(app)).toEqual(['Pasta']);
    expect((await archivio(app)).filter((m) => m === 'user: timer e poi racconta')).toHaveLength(1);
  } finally { await ripristina(app); }
});

test('ricaricata dopo che Filo ha già letto il seguito, tutti e due i messaggi e la risposta stanno a schermo', async ({ app, shell }) => {
  test.setTimeout(60_000);
  try {
    const page = await pronta(app, shell, [{ strumenti: TIMER, trattieni: ['strumenti'], testo: '' }, PENSA]);
    await manda(page, 'timer e poi racconta');
    await expect(page.locator('#stopBtn')).toBeVisible({ timeout: 8_000 });
    await manda(page, 'anche il meteo');
    await expect(page.locator('.dash-bubble-attesa')).toHaveCount(1);
    await lascia(app, 'strumenti');
    await expect.poll(async () => (await chiamate(app)).length, { timeout: 10_000 }).toBe(2);
    expect((await chiamate(app))[1]).toContain('anche il meteo');
    await ricarica(app, page);
    await expect(page.locator('#stopBtn')).toBeVisible({ timeout: 10_000 });
    await lascia(app, 'pensa');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Prima risposta.' })).toHaveCount(1, { timeout: 10_000 });
    await expect(page.locator('.dash-bubble-user', { hasText: 'anche il meteo' })).toHaveCount(1, { timeout: 10_000 });
    await expect(page.locator('#input')).toHaveValue('');
    await page.waitForTimeout(1_000);
    await page.screenshot({ path: 'tests/.shots/verifica-1700-1-letto.png' });
    // La bolla porta anche il segno del timer messo: conta l'inizio.
    const viste = await bolle(page);
    expect(viste).toHaveLength(3);
    expect(viste[0]).toMatch(/^tu: timer e poi racconta/);
    expect(viste[1]).toMatch(/^tu: anche il meteo/);
    expect(viste[2]).toBe('filo: Prima risposta.');
  } finally { await ripristina(app); }
});

test('andati sulle Preferenze nella stessa scheda e tornati, la risposta è a schermo', async ({ app, shell }) => {
  test.setTimeout(60_000);
  try {
    const page = await pronta(app, shell, [PENSA]);
    await manda(page, 'prima domanda');
    await expect(page.locator('.dash-activity-trama').first()).toContainText('Ci penso', { timeout: 8_000 });
    const vai = (url) => app.evaluate(({ BrowserWindow }, u) => {
      const tm = BrowserWindow.getAllWindows().map((w) => w._filoTabs).find(Boolean);
      tm.navigate(tm.activeId, u);
    }, url);
    await vai('filo://options/');
    await expect.poll(() => page.url()).toContain('options');
    await vai('filo://newtab/');
    await expect.poll(() => page.url()).toContain('newtab');
    await expect(page.locator('.dash-bubble-user', { hasText: 'prima domanda' })).toHaveCount(1, { timeout: 10_000 });
    await lascia(app, 'pensa');
    await expect.poll(() => bolle(page), { timeout: 10_000 }).toEqual(['tu: prima domanda', 'filo: Prima risposta.']);
  } finally { await ripristina(app); }
});

test('fermato il turno e ricaricata subito, la home è libera e un messaggio nuovo ha la sua risposta', async ({ app, shell }) => {
  test.setTimeout(60_000);
  try {
    const page = await pronta(app, shell, [PENSA, { testo: 'Risposta nuova.' }]);
    await manda(page, 'prima domanda');
    await expect(page.locator('.dash-activity-trama').first()).toContainText('Ci penso', { timeout: 8_000 });
    await quadratoPronto(page);
    await page.locator('#stopBtn').click();
    await ricarica(app, page);
    await expect(page.locator('.dash-bubble-user', { hasText: 'prima domanda' })).toHaveCount(1, { timeout: 10_000 });
    await page.waitForTimeout(1_500);
    await expect(page.locator('#stopBtn')).toBeHidden();
    await manda(page, 'un\'altra cosa');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Risposta nuova.' })).toHaveCount(1, { timeout: 10_000 });
    expect(await chiamate(app)).toHaveLength(2);
  } finally { await ripristina(app); }
});

test('ricaricata col seguito tornato in casella e rimandato, a scheda chiusa sta nella conversazione una volta', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  try {
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
    await configureModel(app);
    await copione(app, [PENSA]);
    const page = await openTab('filo://newtab/');
    await manda(page, 'prima domanda');
    await expect(page.locator('.dash-activity-trama').first()).toContainText('Ci penso', { timeout: 8_000 });
    await manda(page, 'seguito da non perdere');
    await expect(page.locator('.dash-bubble-attesa')).toHaveCount(1);
    await ricarica(app, page);
    await expect(page.locator('#input')).toHaveValue('seguito da non perdere', { timeout: 10_000 });
    await expect(page.locator('#stopBtn')).toBeVisible();
    await page.locator('#input').press('Enter');
    await expect(page.locator('.dash-bubble-attesa')).toHaveCount(1);
    await app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().map((w) => w._filoTabs).find(Boolean);
      tm.closeTab(tm.activeId);
    });
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
    await lascia(app, 'pensa');
    await expect.poll(() => archivio(app), { timeout: 15_000 }).toEqual(['user: prima domanda', 'filo: Prima risposta.', 'user: seguito da non perdere']);
  } finally { await ripristina(app); }
});
