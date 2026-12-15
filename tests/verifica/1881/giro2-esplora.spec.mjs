// Verifica #1881 giro 2: esplorazione del ripristino e dell'annullo, coi passi dell'utente.

import { test, expect } from '../../fixtures/electron.mjs';
import { clickConfirm, confirmState, scrollConfirmToEnd } from '../../helpers/confirm.mjs';

const PROXY = 'http://mario:segreta123@proxy.example.com:8080';
const PROXY_R = 'socks5://anna:altra456@res.example.com:7000';
const CHIAVE = 'AIzaChiaveDiProva123';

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
    const orig = globalThis.__v_orig || globalThis.SN_PROVIDERS.streamCompleteWithFallback;
    globalThis.__v_orig = orig;
    let n = 0;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta, onToolCall }) => {
      const giro = g[Math.min(n, g.length - 1)];
      n += 1;
      const calls = giro.toolCalls || [];
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (giro.text) { try { onDelta && onDelta(giro.text); } catch (_) {} }
      return {
        model: attempts[0].model, provider: attempts[0].provider, usage: {},
        text: giro.text || '', toolCalls: calls, reasoningDetails: [], finishReason: calls.length ? 'tool_calls' : 'stop',
      };
    };
  }, giri);
}
const premi = (pulsante, text = '', id = 'p1') => ({
  text, toolCalls: [{ id, name: 'PULSANTE_PREFERENZE', arguments: JSON.stringify({ pulsante }) }],
});
const annulla = (id = 'u1') => ({ text: '', toolCalls: [{ id, name: 'ANNULLA_CAMBIO', arguments: '{}' }] });
const impostazioni = (app) => app.evaluate(async () => globalThis.SN_STORAGE.getSettings());
async function scrivi(page, testo) {
  await page.bringToFront();
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
}
async function segreti(app) {
  await app.evaluate(async (_e, v) => globalThis.SN_STORAGE.updateSettings({
    theme: 'dark',
    proxy: { datacenter: v.p, residential: v.r, bypass: '*.local', defaultCountry: 'de' },
    security: { safeBrowse: { safeBrowsingKey: v.k } },
  }), { p: PROXY, r: PROXY_R, k: CHIAVE });
}
async function accetta(page) {
  const s = await confirmState(page);
  if (s && s.hasInput) await page.evaluate(() => window.SN_CONFIRM_UI._test.fill('conferma'));
  await expect.poll(() => page.evaluate(() => window.SN_CONFIRM_UI._test.click('ok') || window.SN_CONFIRM_UI._test.click('danger')), { timeout: 5_000 }).toBe(true);
}
async function segretiCiSono(app, dove) {
  const s = await impostazioni(app);
  expect(s.proxy.datacenter, dove).toBe(PROXY);
  expect(s.proxy.residential, dove).toBe(PROXY_R);
  expect(s.security.safeBrowse.safeBrowsingKey, dove).toBe(CHIAVE);
}

test('chat: ripristino, conferma, «annulla, rimetti com\'era» dal bottone; proxy e chiave restano, il tema torna', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await configura(app);
  await segreti(app);
  await modelloFinto(app, [premi('ripristina_tutto', 'Ti chiedo conferma.'), { text: 'Fatto.' }]);
  await scrivi(chat, 'rimetti tutte le impostazioni di serie');
  await expect.poll(async () => (await confirmState(chat))?.text || '', { timeout: 8_000 }).toContain('tema: scuro');
  const riquadro = (await confirmState(chat)).text;
  expect(riquadro).not.toContain('segreta123');
  await scrollConfirmToEnd(chat);
  console.log('STATO RIPRISTINO', JSON.stringify(await confirmState(chat)));
  await accetta(chat);
  await expect.poll(async () => (await impostazioni(app)).theme, { timeout: 8_000 }).toBe('system');
  await segretiCiSono(app, 'dopo il ripristino dalla chat');
  expect((await impostazioni(app)).proxy.defaultCountry).toBe('us');

  await modelloFinto(app, [annulla(), { text: 'Ecco il bottone.' }]);
  await scrivi(chat, 'annulla, rimetti com\'era');
  const bottone = chat.locator('.dash-action-btn').last();
  await expect(bottone).toBeVisible({ timeout: 15_000 });
  const etichetta = (await bottone.innerText()).trim();
  await chat.screenshot({ path: 'tests/.shots/verifica-1881-annullo-bottone.png' });
  console.log('ETICHETTA', JSON.stringify(etichetta));
  expect(etichetta).not.toMatch(/prima di:?\s*$/);
  expect(etichetta).not.toMatch(/:\s*$/);
  expect(chat.locator('body')).not.toContainText('segreta123');
  await bottone.click();
  await expect.poll(async () => (await confirmState(chat))?.text || '', { timeout: 8_000 }).not.toBe('');
  console.log('RIQUADRO ANNULLO', JSON.stringify(await confirmState(chat)));
  await scrollConfirmToEnd(chat);
  await accetta(chat);
  await expect.poll(async () => (await impostazioni(app)).theme, { timeout: 8_000 }).toBe('dark');
  await segretiCiSono(app, 'dopo l\'annullo a parole');
  expect((await impostazioni(app)).proxy.defaultCountry).toBe('de');
  expect((await impostazioni(app)).proxy.bypass).toBe('*.local');
});

test('pagina Preferenze: ripristino, poi annulla dalla riga nella home; proxy e chiave restano, anche dopo un secondo ripristino', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const home = await homeDi(app);
  await segreti(app);
  const prefs = await openTab('filo://preferences/preferences.html');
  await prefs.locator('#resetAllSettings').click();
  await expect.poll(async () => (await confirmState(prefs))?.text || '', { timeout: 5_000 }).toContain('proxy');
  await scrollConfirmToEnd(prefs);
  await clickConfirm(prefs, 'ok');
  await expect.poll(async () => (await impostazioni(app)).theme, { timeout: 5_000 }).toBe('system');
  await segretiCiSono(app, 'dopo il ripristino dalla pagina');
  // La pagina si ricarica da sola: niente di suo riscrive i campi.
  await prefs.waitForTimeout(1500);
  await segretiCiSono(app, 'dopo la ricarica della pagina');
  await home.bringToFront();
  const riga = home.locator('.dash-cambio', { hasText: 'dalle Preferenze' }).last();
  await expect(riga).toBeVisible({ timeout: 10_000 });
  await riga.locator('.dash-cambio-annulla').click();
  await expect.poll(async () => (await impostazioni(app)).theme, { timeout: 5_000 }).toBe('dark');
  await segretiCiSono(app, 'dopo l\'annullo dalla riga');
});

test('chat: «rimetti tutti i colori di serie» con un solo valore delle schede cambiato, poi il segno lo rimette', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await configura(app);
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ tabColor: { saturazione_tab: 0.2, opacita_tab: 0.95 } }));
  await modelloFinto(app, [premi('ripristina_aspetto', ''), { text: 'Rimesso.' }]);
  await scrivi(chat, 'rimetti tutti i colori di serie');
  await expect.poll(async () => (await impostazioni(app)).tabColor.saturazione_tab, { timeout: 8_000 }).toBe(1.0);
  expect((await impostazioni(app)).tabColor.opacita_tab).toBe(0.6);
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'Rimesso.' })).toBeVisible({ timeout: 10_000 });
  await expect(chat.locator('body')).not.toContainText('già tutto');
  const bolla = chat.locator('.dash-bubble-user', { hasText: 'rimetti tutti i colori di serie' });
  const segno = bolla.locator('.dash-cambi-segno');
  await expect(segno).toBeVisible({ timeout: 5_000 });
  await segno.hover();
  await chat.screenshot({ path: 'tests/.shots/verifica-1881-colori-segno.png' });
  await bolla.locator('.dash-cambi-pop .dash-cambi-annulla').click();
  await expect.poll(async () => (await impostazioni(app)).tabColor.saturazione_tab, { timeout: 8_000 }).toBe(0.2);
  expect((await impostazioni(app)).tabColor.opacita_tab).toBe(0.95);

  // Tutto di serie davvero: allora sì, «già tutto di serie».
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ tabColor: globalThis.SN_TAB_COLOR.defaultParams(), themeTokens: {} }));
  await modelloFinto(app, [premi('ripristina_aspetto', '', 'p2'), { text: 'Era già così.' }]);
  await scrivi(chat, 'rimetti di nuovo i colori di serie');
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'Era già così.' })).toBeVisible({ timeout: 10_000 });
});
