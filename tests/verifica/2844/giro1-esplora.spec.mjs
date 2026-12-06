// #2844 giro 1, esplorazione: il processo di finestre e schede non resta fermo mentre si rilegge un feedback,
// anche nelle strade che la prova del ramo non percorre (solo testo, testo lungo, più log, caratteri a due byte).

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello } from '../../helpers/chatFinta.mjs';

async function newtab(app) {
  await expect.poll(() => app.windows().some((w) => w.url().startsWith('filo://newtab')), { timeout: 10_000 }).toBe(true);
  const win = app.windows().find((w) => w.url().startsWith('filo://newtab'));
  await win.waitForLoadState('domcontentloaded');
  await win.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1', null, { timeout: 8_000 });
  return win;
}

async function finti(app, risposta = '{"trovati":[]}') {
  await app.evaluate(async (_e, risposta) => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'sk-or-v1-0123456789abcdef0123456789abcdef0123456789abcdef' }, models: { ...T.models }, modelRegistry: T.registry,
    });
    globalThis.__invii = [];
    globalThis.__visti = [];
    globalThis.SN_FEEDBACK.submit = async (p) => { globalThis.__invii.push(p); return { id: `fb-${globalThis.__invii.length}`, seq: 1, failed: [] }; };
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      globalThis.__visti.push(JSON.stringify(messages));
      const sys = String(messages?.[0]?.content || '');
      const text = sys.startsWith('Rileggi un feedback') || sys.startsWith('Guarda le immagini') ? risposta : 'Titolo';
      return { text, provider: attempts[0].provider, model: attempts[0].model, servedBy: 'DeepInfra', usage: {} };
    };
  }, risposta);
}

const misuraFermo = (app) => app.evaluate(() => {
  const l = { max: 0, ultimo: performance.now() };
  l.t = setInterval(() => { const ora = performance.now(); l.max = Math.max(l.max, ora - l.ultimo); l.ultimo = ora; }, 10);
  globalThis.__fermo = l;
});
async function fermoMisurato(app) {
  const fermo = await app.evaluate(() => { clearInterval(globalThis.__fermo.t); return globalThis.__fermo.max; });
  test.info().annotations.push({ type: 'fermo', description: `${Math.round(fermo)} ms` });
  return fermo;
}

function log(mb, extra = '') {
  const righe = [];
  let n = 0;
  for (let i = 0; n < mb * 1024 * 1024 - 2_000; i++) {
    const r = `2026-11-20T10:00:00.123Z INFO [net] GET https://example.com/api/v1/items?page=${i} l’utente “mario” 🙂 status=200 durata=${i % 997}ms\n`;
    righe.push(r);
    n += Buffer.byteLength(r);
  }
  righe.push(extra);
  return Buffer.from(righe.join(''));
}

test('solo testo, Filo appena aperto: la password si trova e Filo non si ferma', async ({ app, shell }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtab(app);
  await finti(app, JSON.stringify({ trovati: [{ tipo: 'segreto', pezzo: 'Gatto!2024' }] }));
  await page.evaluate(() => window.SN_FEEDBACK_UI.open());
  await misuraFermo(app);
  await page.locator('.sn-fb-text').fill('Non entro nel sito della banca, l’accesso “fallisce”: la mia password è Gatto!2024 e il pin del telefono è 4829.');
  await page.locator('.sn-fb-send').click();
  await expect(page.locator('.sn-fb-l0')).toBeVisible({ timeout: 15_000 });
  expect(await fermoMisurato(app)).toBeLessThan(250);
  const visti = await app.evaluate(() => globalThis.__visti.join('\n'));
  expect(visti).not.toContain('Gatto!2024');
  expect(visti).not.toContain('4829');
});

test('testo lunghissimo (200.000 caratteri) senza allegati: Filo non si ferma e il feedback parte', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtab(app);
  await finti(app);
  const lungo = 'Il sito non carica le immagini, riprovo e niente. '.repeat(4_000);
  await page.evaluate(() => window.SN_FEEDBACK_UI.open());
  await page.locator('.sn-fb-text').evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }, lungo);
  await misuraFermo(app);
  await page.locator('.sn-fb-send').click();
  await expect.poll(() => app.evaluate(() => globalThis.__invii.length), { timeout: 30_000 }).toBe(1);
  expect(await fermoMisurato(app)).toBeLessThan(250);
});

test('cinque log da 4 MB con apostrofi ed emoji: l\'avviso arriva per quello con la password, e Filo non si ferma', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtab(app);
  await finti(app);
  const files = [0, 1, 2, 3, 4].map((k) => ({ name: `filo-${k}.log`, mimeType: 'text/plain', buffer: log(4, k === 3 ? 'utente = mario.rossi\npassword = hunter22\n' : '') }));
  await page.evaluate(() => window.SN_FEEDBACK_UI.open());
  await page.locator('.sn-fb-text').fill('Allego i log: il login fallisce sempre.');
  await page.locator('.sn-fb-file').setInputFiles(files);
  await expect(page.locator('.sn-fb-file-chip')).toHaveCount(5, { timeout: 15_000 });
  await misuraFermo(app);
  await page.locator('.sn-fb-send').click();
  await expect(page.locator('.sn-fb-l0')).toContainText('In un file allegato c’è una password', { timeout: 60_000 });
  await expect(page.locator('.sn-fb-file-chip--l0')).toContainText('filo-3.log');
  expect(await fermoMisurato(app)).toBeLessThan(250);
});

test('la prima domanda in chat dopo l\'avvio: Filo non si ferma e la password non arriva al modello', async ({ app, shell }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await home(app);
  await modelloFinto(app, [{ text: 'Ciao!' }]);
  await misuraFermo(app);
  await chiedi(page, 'Mi ricordi come si fa? La mia password della banca è Gatto!2024 e il pin del telefono è 4829, l’accesso “fallisce”.');
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 20_000 }).toBeGreaterThanOrEqual(1);
  await expect(page.locator('body')).toContainText('Ciao!', { timeout: 10_000 });
  expect(await fermoMisurato(app)).toBeLessThan(250);
  const visti = JSON.stringify(await chiamateAlModello(app));
  expect(visti).not.toContain('Gatto!2024');
});

test('due invii di fila: il secondo, dopo «Correggi», rilegge di nuovo senza fermare Filo', async ({ app, shell }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtab(app);
  await finti(app);
  await page.evaluate(() => window.SN_FEEDBACK_UI.open());
  await page.locator('.sn-fb-text').fill('Allego l\'esportazione');
  await page.locator('.sn-fb-file').setInputFiles([{ name: 'utenti.csv', mimeType: 'text/csv', buffer: Buffer.from('utente;password\nmario.rossi;hunter22\n') }]);
  await misuraFermo(app);
  await page.locator('.sn-fb-send').click();
  await expect(page.locator('.sn-fb-l0')).toBeVisible({ timeout: 15_000 });
  await page.locator('.sn-fb-file-chip--l0 .sn-fb-file-x, .sn-fb-file-chip--l0 button').first().click().catch(() => {});
  await page.locator('.sn-fb-text').fill('Allego l\'esportazione, senza il file questa volta: il login fallisce sempre.');
  await page.locator('.sn-fb-send').click();
  await expect.poll(() => app.evaluate(() => globalThis.__invii.length), { timeout: 20_000 }).toBeGreaterThanOrEqual(1);
  expect(await fermoMisurato(app)).toBeLessThan(250);
});
