// Verifica #1378.1, giro 1: il video si sposta, la carta della home dice la partita, e torna «Gioca» quando non c'è più.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SHOTS = join(ROOT, 'tests', '.shots');
const URL_GIOCO = 'filo://scacchissimi/scacchissimi.html';

async function finestraCon(app, prefisso) {
  let w = null;
  await expect.poll(() => {
    w = app.windows().find((x) => { try { return x.url().startsWith(prefisso); } catch (_) { return false; } }) || null;
    return Boolean(w);
  }, { timeout: 10_000, intervals: [100] }).toBe(true);
  await w.waitForLoadState('domcontentloaded');
  return w;
}
const mosse = (gioco) => gioco.locator('#moves-list').innerText();
async function iniziaPartita(gioco, modello) {
  await expect(gioco.locator('#main-menu')).toBeVisible();
  await gioco.click('#llm-challenge-btn');
  await gioco.click(`#llm-menu [data-model="${modello}"]`);
  await gioco.locator('.family-picker__options button').first().click();
  await gioco.locator('.family-picker__confirm').click();
  await expect(gioco.locator('#piece-gallery .piece-option').first()).toBeVisible();
}
async function piazzaUnPezzo(gioco) {
  const prima = await mosse(gioco);
  if (!(await gioco.locator('#piece-gallery .piece-option.piece-selected').count())) {
    await gioco.locator('#piece-gallery .piece-option:not([disabled])').first().click();
  }
  for (const y of [9, 8, 7]) {
    for (let x = 0; x < 8; x++) {
      if (await gioco.locator(`#chessboard .square[data-x="${x}"][data-y="${y}"] .token`).count()) continue;
      await gioco.locator(`#chessboard .square[data-x="${x}"][data-y="${y}"]`).click();
      if ((await mosse(gioco)) !== prima) return;
    }
  }
  throw new Error('nessuna casella ha accettato il pezzo');
}
const schedeDelGioco = (app) => app.evaluate(({ BrowserWindow }, u) => {
  let n = 0;
  for (const w of BrowserWindow.getAllWindows()) n += (w._filoTabs ? w._filoTabs.tabs.filter((x) => String(x.url).startsWith(u)) : []).length;
  return n;
}, URL_GIOCO);

test('il secondo video del tutorial si sposta, e una richiesta a pezzi ha il suo pezzo', async ({ openTab }) => {
  test.setTimeout(60_000);
  const gioco = await openTab(URL_GIOCO);
  await expect(gioco.locator('#main-menu')).toBeVisible();
  const r = await gioco.evaluate(async () => {
    const x = await fetch('filo://scacchissimi/tutorial/insetti.mp4', { headers: { Range: 'bytes=100-199' } });
    const b = await x.arrayBuffer();
    return { status: x.status, n: b.byteLength, cr: x.headers.get('content-range') };
  });
  expect(r.status).toBe(206);
  expect(r.n).toBe(100);
  const v = await gioco.evaluate(async () => {
    const el = document.createElement('video');
    el.src = 'filo://scacchissimi/tutorial/insetti.mp4';
    el.preload = 'metadata';
    document.body.appendChild(el);
    await new Promise((ok) => { el.onloadedmetadata = ok; setTimeout(ok, 15000); });
    const meta = el.duration * 0.75;
    el.currentTime = meta;
    await new Promise((ok) => { el.onseeked = ok; setTimeout(ok, 8000); });
    return { durata: el.duration, pos: el.currentTime, voluto: meta };
  });
  expect(v.pos).toBeGreaterThan(v.voluto - 1);
});

test('tornato al menu del gioco, la carta della home torna «Gioca»', async ({ app }) => {
  test.setTimeout(90_000);
  const casa = await home(app);
  const carta = casa.locator('#tieni .dash-carta[data-tipo="scacchissimi"]');
  await carta.locator('.dash-carta-az.principale').click();
  const gioco = await finestraCon(app, URL_GIOCO);
  await iniziaPartita(gioco, 'AI');
  await piazzaUnPezzo(gioco);
  await expect(carta.locator('.dash-carta-az.principale')).toHaveText('Riprendi', { timeout: 15_000 });
  // «Riprendi» con il gioco già aperto: non apre una seconda scheda del gioco.
  await carta.locator('.dash-carta-az.principale').click();
  await casa.waitForTimeout(1500);
  expect(await schedeDelGioco(app)).toBe(1);
  await gioco.evaluate(() => window.uiInstance._returnToMenu());
  await expect(carta.locator('.dash-carta-az.principale')).toHaveText('Gioca', { timeout: 15_000 });
});

test('contro un modello di Filo la carta dice il nome del modello, non la sua sigla', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const registro = await app.evaluate(() => globalThis.SN_TEST_MODELS.registry);
  await app.evaluate(async (_e, reg) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, modelRegistry: reg, models: { [C.ACTIONS.FILO_CHAT]: 'deepseek', [C.ACTIONS.SCACCHISSIMI]: 'deepseek-flash' } });
    let n = 0;
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const domanda = String(messages.at(-1).content);
      const pezzo = ((domanda.match(/AVAILABLE: ([^(,\n]+)/) || [])[1] || 'Torre').trim();
      const c = ['a10', 'b10', 'c10', 'd10'][n++ % 4];
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: `<move>${pezzo} ${c}</move>`, finishReason: 'stop' };
    };
  }, registro);
  const casa = await home(app);
  const gioco = await openTab(URL_GIOCO);
  await iniziaPartita(gioco, 'gemma');
  await piazzaUnPezzo(gioco);
  const carta = casa.locator('#tieni .dash-carta[data-tipo="scacchissimi"]');
  await expect(carta.locator('.dash-carta-az.principale')).toHaveText('Riprendi', { timeout: 15_000 });
  await carta.screenshot({ path: join(SHOTS, 'verifica-1378-carta-modello.png') });
  await expect(carta).toContainText('Gemma');
});

test('tolta la chiave a partita iniziata contro un modello, la carta tiene il nome del modello', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const registro = await app.evaluate(() => globalThis.SN_TEST_MODELS.registry);
  await app.evaluate(async (_e, reg) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, modelRegistry: reg, models: { [C.ACTIONS.FILO_CHAT]: 'deepseek', [C.ACTIONS.SCACCHISSIMI]: 'deepseek-flash' } });
    let n = 0;
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const domanda = String(messages.at(-1).content);
      const pezzo = ((domanda.match(/AVAILABLE: ([^(,\n]+)/) || [])[1] || 'Torre').trim();
      const c = ['a10', 'b10', 'c10', 'd10'][n++ % 4];
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: `<move>${pezzo} ${c}</move>`, finishReason: 'stop' };
    };
  }, registro);
  const casa = await home(app);
  const gioco = await openTab(URL_GIOCO);
  await iniziaPartita(gioco, 'gemma');
  await piazzaUnPezzo(gioco);
  const carta = casa.locator('#tieni .dash-carta[data-tipo="scacchissimi"]');
  await expect(carta).toContainText('Gemma', { timeout: 15_000 });
  const opt = await openTab('filo://options/options.html');
  const r = await opt.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { apiKeys: {} } }));
  expect(r).toMatchObject({ ok: true });
  await expect.poll(() => gioco.evaluate(() => window.filoScacchissimi.motivoSpento('gemma')), { timeout: 10_000 }).not.toBe('');
  await expect.poll(async () => (await mosse(gioco)).split('\n').filter((x) => x.trim()).length, { timeout: 20_000 }).toBeGreaterThanOrEqual(2);
  await gioco.reload();
  await gioco.waitForTimeout(3000);
  await carta.screenshot({ path: join(SHOTS, 'verifica-1378-carta-senza-chiave.png') });
  await expect(carta).toContainText('Gemma');
});

test('partita fra due persone: la carta lo dice', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const casa = await home(app);
  const gioco = await openTab(URL_GIOCO);
  await expect(gioco.locator('#main-menu')).toBeVisible();
  await gioco.click('#local-game-btn');
  for (let i = 0; i < 2 && await gioco.locator('.family-picker__confirm').isVisible({ timeout: 3000 }).catch(() => false); i++) {
    await gioco.locator('.family-picker__options button').first().click();
    await gioco.locator('.family-picker__confirm').click();
  }
  await piazzaUnPezzo(gioco);
  const carta = casa.locator('#tieni .dash-carta[data-tipo="scacchissimi"]');
  await expect(carta).toContainText('un\'altra persona', { timeout: 15_000 });
  await casa.screenshot({ path: join(SHOTS, 'verifica-1378-home.png') });
});
