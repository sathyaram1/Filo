// Verifica #1689 giro 1: esplorazione (ripristino a velocità umana, importazione chiesta con Sicurezza già aperta).

import { test, expect } from '../../fixtures/electron.mjs';
import { confirmState, mouseClickConfirm as cliccaSubito, scrollConfirmToEnd, aspettaConfermaPronta } from '../../helpers/confirm.mjs';

// Il riquadro ignora i gesti per mezzo secondo e accende OK solo col testo letto fino in fondo (#592).
async function mouseClickConfirm(page, which) {
  await aspettaConfermaPronta(page);
  await scrollConfirmToEnd(page);
  await cliccaSubito(page, which);
}

async function trovaPagina(app, prova, timeout = 10_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const p = app.windows().find((w) => { try { return prova(w.url()); } catch (_) { return false; } });
    if (p) { await p.waitForLoadState('domcontentloaded'); return p; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('pagina non trovata');
}
const homeDi = (app) => trovaPagina(app, (u) => u.startsWith('filo://newtab') && !u.includes('incognito') && !u.includes('accoglienza'));

async function configura(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
  });
}
async function modelloFinto(app, giri) {
  await app.evaluate(async (_e, g) => {
    globalThis.__pp_tool = [];
    let n = 0;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, onToolCall }) => {
      const giro = g[Math.min(n, g.length - 1)];
      n += 1;
      const ultimo = [...messages].reverse().find((m) => m.role === 'tool');
      if (ultimo) globalThis.__pp_tool.push(String(ultimo.content || ''));
      const calls = giro.toolCalls || [];
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (giro.text) { try { onDelta && onDelta(giro.text); } catch (_) {} }
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: giro.text || '', toolCalls: calls, reasoningDetails: [], finishReason: calls.length ? 'tool_calls' : 'stop' };
    };
  }, giri);
}
const premi = (pulsante, text = '', id = 'p1') => ({ text, toolCalls: [{ id, name: 'PULSANTE_PREFERENZE', arguments: JSON.stringify({ pulsante }) }] });
async function scrivi(page, testo) {
  await page.bringToFront();
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
}
const impostazioni = (app) => app.evaluate(async () => globalThis.SN_STORAGE.getSettings());

test('colore scritto a tastiera, poi «Ripristina tutto» e OK col mouse: resta il predefinito', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const page = await openTab('filo://preferences/preferences.html');
  await page.waitForSelector('#tok-accent');
  await page.locator('#resetAllSettings').scrollIntoViewIfNeeded();
  await page.locator('#tok-accent').scrollIntoViewIfNeeded();
  await page.locator('#tok-accent').click();
  await page.keyboard.press('Control+A');
  const t0 = Date.now();
  await page.keyboard.type('#1a7d3a');
  await page.locator('#resetAllSettings').click();
  await mouseClickConfirm(page, 'ok');
  console.log(`[misura] battuta → OK in ${Date.now() - t0} ms`);
  await new Promise((r) => setTimeout(r, 4000));
  expect(((await impostazioni(app)).themeTokens || {}).accent ?? null).toBeNull();
});

test('durata degli avvisi scritta, poi «Ripristina tutto» e OK: resta il predefinito', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const page = await openTab('filo://preferences/preferences.html');
  await page.waitForSelector('#notifDuration');
  await page.locator('#notifDuration').click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('42');
  await page.locator('#resetAllSettings').click();
  await mouseClickConfirm(page, 'ok');
  await new Promise((r) => setTimeout(r, 4000));
  expect((await impostazioni(app)).notifications.durationSec).toBe(5);
});

test('«importa i miei dati» con la pagina Sicurezza già aperta, chiesto due volte: la scelta del file si apre ogni volta', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await configura(app);
  await app.evaluate(({ dialog }) => {
    globalThis.__aperture = 0;
    dialog.showOpenDialog = async () => { globalThis.__aperture += 1; return { canceled: true }; };
  });
  const sic = await openTab('filo://security/security.html');
  await sic.waitForSelector('#sec-import-btn');
  await modelloFinto(app, [premi('importa_dati'), { text: 'Scegli il file.' }]);
  await scrivi(chat, 'importa i miei dati');
  await expect.poll(() => app.evaluate(() => globalThis.__aperture), { timeout: 15_000, message: 'prima richiesta' }).toBe(1);
  await new Promise((r) => setTimeout(r, 1000));
  await modelloFinto(app, [premi('importa_dati', '', 'p2'), { text: 'Scegli il file, di nuovo.' }]);
  await scrivi(chat, 'importa i miei dati, di nuovo');
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'Scegli il file, di nuovo.' })).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => app.evaluate(() => globalThis.__aperture), { timeout: 10_000, message: 'seconda richiesta' }).toBe(2);
});

test('«rimetti tutte le impostazioni di serie» con un valore appena scritto nelle Preferenze aperte nella stessa finestra', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await configura(app);
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }));
  const prefs = await openTab('filo://preferences/preferences.html');
  await prefs.waitForSelector('#notifDuration');
  await prefs.locator('#notifDuration').click();
  await prefs.keyboard.press('Control+A');
  await prefs.keyboard.type('42');
  await modelloFinto(app, [premi('ripristina_tutto', 'Ti chiedo conferma.'), { text: 'Fatto.' }]);
  await scrivi(chat, 'rimetti tutte le impostazioni di serie');
  await expect.poll(async () => (await confirmState(chat))?.text || '', { timeout: 8_000 }).toContain('tema: scuro');
  await scrollConfirmToEnd(chat);
  await mouseClickConfirm(chat, 'ok');
  await expect.poll(async () => (await impostazioni(app)).theme, { timeout: 5_000 }).toBe('system');
  await new Promise((r) => setTimeout(r, 4000));
  expect((await impostazioni(app)).notifications.durationSec).toBe(5);
  await prefs.bringToFront();
  await expect.poll(() => prefs.evaluate(() => document.querySelector('#notifDuration')?.value), { timeout: 5_000 }).toBe('5');
});
