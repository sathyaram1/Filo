// #1619.1, #1619.3, #1619.5 — il ripristino di tutte le impostazioni (dalla chat e dalla pagina) lascia proxy e chiave
// dei siti pericolosi, anche dopo «annulla»; quello dell'aspetto rimette anche il colore delle schede; il bottone
// dell'annullo chiesto a parole dice il cambio che rimette.

import { test, expect } from './fixtures/electron.mjs';
import { clickConfirm, confirmState, scrollConfirmToEnd } from './helpers/confirm.mjs';

const PROXY = 'http://mario:Segreta-1619@gate.esempio.it:8080';
const CHIAVE = 'AIzaChiaveDiProva1619';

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
const impostazioni = (app) => app.evaluate(async () => globalThis.SN_STORAGE.getSettings());
const segreti = async (app) => {
  const s = await impostazioni(app);
  return { proxy: s.proxy.datacenter, chiave: s.security.safeBrowse.safeBrowsingKey };
};

async function prepara(app) {
  await app.evaluate(async (_e, { proxy, chiave }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      theme: 'dark',
      proxy: { datacenter: proxy },
      security: { safeBrowse: { safeBrowsingKey: chiave } },
    });
  }, { proxy: PROXY, chiave: CHIAVE });
}

// Il modello finto risponde alla frase dell'utente: lo strumento della prima voce che la frase contiene, poi «Fatto.».
async function modello(app, voci) {
  await app.evaluate(async (_e, v) => {
    const orig = globalThis.SN_PROVIDERS.streamCompleteWithFallback;
    globalThis.__ra_restore = () => { globalThis.SN_PROVIDERS.streamCompleteWithFallback = orig; };
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, onToolCall }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      const ultimo = messages[messages.length - 1];
      const utente = [...messages].reverse().find((m) => m.role === 'user');
      const detto = utente ? (typeof utente.content === 'string' ? utente.content : JSON.stringify(utente.content)) : '';
      const voce = ultimo && ultimo.role !== 'tool' ? v.find((x) => detto.includes(x.frase)) : null;
      if (voce) {
        const calls = [{ id: `t${Date.now()}`, name: voce.nome, arguments: JSON.stringify(voce.args || {}) }];
        for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
        return { ...base, text: '', toolCalls: calls, finishReason: 'tool_calls' };
      }
      try { onDelta && onDelta('Fatto.'); } catch (_) {}
      return { ...base, text: 'Fatto.', toolCalls: [], finishReason: 'stop' };
    };
  }, voci);
}
const ripristina = (app) => app.evaluate(() => { try { globalThis.__ra_restore?.(); } catch (_) {} });

async function scrivi(page, testo) {
  await page.bringToFront();
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
}
// Il diario si apre in due passi: il nodo della risposta, poi il passo che contiene la riga.
async function rigaDelDiario(chat, testo) {
  const diario = chat.locator('.dash-activity').last();
  await expect(diario).toBeVisible({ timeout: 10_000 });
  const riga = diario.locator('.dash-activity-row', { hasText: testo });
  const apri = async (testa) => { if ((await testa.getAttribute('aria-expanded')) !== 'true') await testa.click(); };
  if (!(await riga.isVisible().catch(() => false))) {
    await apri(diario.locator('.dash-activity-head'));
    await apri(diario.locator('.dash-activity-seg', { hasText: testo }).locator('.dash-activity-seg-head'));
  }
  return riga;
}

test('#1619.1 e #1619.5: ripristino dalla chat, proxy e chiave restano; «annulla, rimetti com\'era» ha il bottone col cambio', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await prepara(app);
  await modello(app, [
    { frase: 'rimetti tutte le impostazioni di serie', nome: 'PULSANTE_PREFERENZE', args: { pulsante: 'ripristina_tutto' } },
    { frase: 'annulla, rimetti com', nome: 'ANNULLA_CAMBIO' },
  ]);
  await scrivi(chat, 'rimetti tutte le impostazioni di serie');
  await expect.poll(async () => (await confirmState(chat))?.text || '', { timeout: 10_000 }).toContain('tema: scuro');
  const riquadro = (await confirmState(chat)).text;
  expect(riquadro).toContain('i proxy, la chiave del controllo dei siti pericolosi');
  // Le credenziali non si leggono né nel riquadro né in chat.
  expect(riquadro).not.toContain('Segreta-1619');
  expect(riquadro).not.toContain(CHIAVE);
  await scrollConfirmToEnd(chat);
  await clickConfirm(chat, 'ok');
  await expect.poll(async () => (await impostazioni(app)).theme, { timeout: 5_000 }).toBe('system');
  expect(await segreti(app), 'proxy e chiave restano dopo il ripristino').toEqual({ proxy: PROXY, chiave: CHIAVE });

  await scrivi(chat, 'annulla, rimetti com\'era');
  const bottone = chat.locator('.dash-action-btn', { hasText: 'Rimettere com\'era prima di' }).last();
  await expect(bottone).toBeVisible({ timeout: 10_000 });
  await expect(bottone).toContainText('tema: scuro');
  expect(await bottone.innerText()).not.toMatch(/prima di\s*$/);
  await bottone.scrollIntoViewIfNeeded();
  await chat.screenshot({ path: 'tests/.shots/1619-5-bottone-annullo.png' });
  await bottone.click();
  await expect.poll(async () => (await confirmState(chat))?.text || '', { timeout: 10_000 }).toContain('tema: scuro');
  await scrollConfirmToEnd(chat);
  const stato = await confirmState(chat);
  // Rimettere com'era può riabbassare una difesa: lì la conferma vuole la parola.
  if (stato.hasInput) await chat.evaluate(() => window.SN_CONFIRM_UI._test.fill('conferma'));
  expect(await chat.evaluate(() => window.SN_CONFIRM_UI._test.click('danger') || window.SN_CONFIRM_UI._test.click('ok')), JSON.stringify(stato)).toBe(true);
  await expect.poll(async () => (await impostazioni(app)).theme, { timeout: 8_000 }).toBe('dark');
  expect(await segreti(app), 'proxy e chiave ci sono ancora dopo l\'annullo').toEqual({ proxy: PROXY, chiave: CHIAVE });
  const testoChat = await chat.locator('#thread, body').first().innerText();
  expect(testoChat).not.toContain('Segreta-1619');
  expect(testoChat).not.toContain(CHIAVE);
  await ripristina(app);
});

test('#1619.1: ripristino dal pulsante della pagina Preferenze, proxy e chiave restano anche dopo «annulla» nella home', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const home = await homeDi(app);
  await prepara(app);
  const prefs = await openTab('filo://preferences/preferences.html');
  await prefs.locator('#resetAllSettings').click();
  await expect.poll(async () => (await confirmState(prefs))?.text || '', { timeout: 5_000 }).toContain('i proxy, la chiave del controllo dei siti pericolosi');
  await scrollConfirmToEnd(prefs);
  await clickConfirm(prefs, 'ok');
  await expect.poll(async () => (await impostazioni(app)).theme, { timeout: 5_000 }).toBe('system');
  expect(await segreti(app)).toEqual({ proxy: PROXY, chiave: CHIAVE });
  await home.bringToFront();
  const riga = home.locator('.dash-cambio', { hasText: 'dalle Preferenze' }).last();
  await expect(riga).toBeVisible({ timeout: 10_000 });
  await riga.locator('.dash-cambio-annulla').click();
  await expect.poll(async () => (await impostazioni(app)).theme, { timeout: 5_000 }).toBe('dark');
  expect(await segreti(app)).toEqual({ proxy: PROXY, chiave: CHIAVE });
});

test('#1619.3: «rimetti tutti i colori di serie» rimette anche il colore delle schede, e il segno lo riporta', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await prepara(app);
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ themeTokens: {}, tabColor: { saturazione_tab: 0.2 } }));
  await modello(app, [{ frase: 'rimetti tutti i colori di serie', nome: 'PULSANTE_PREFERENZE', args: { pulsante: 'ripristina_aspetto' } }]);
  const prima = Date.now();
  await scrivi(chat, 'rimetti tutti i colori di serie');
  await expect.poll(async () => (await impostazioni(app)).tabColor.saturazione_tab, { timeout: 8_000 }).toBe(1);
  console.log(`[misura] ripristino dell'aspetto dalla chat: ${Date.now() - prima} ms`);
  // L'esito dice cosa ha rimesso, non «già tutto di serie».
  await expect(await rigaDelDiario(chat, 'Aspetto di serie · 1 valore cambiato')).toBeVisible();
  expect(await chat.locator('.dash-activity').last().innerText()).not.toMatch(/già tutto/i);
  const bolla = chat.locator('.dash-bubble-user', { hasText: 'rimetti tutti i colori di serie' });
  const segno = bolla.locator('.dash-cambi-segno');
  await expect(segno).toBeVisible({ timeout: 5_000 });
  await segno.hover();
  await bolla.locator('.dash-cambi-pop .dash-cambi-annulla').click();
  await expect.poll(async () => (await impostazioni(app)).tabColor.saturazione_tab, { timeout: 5_000 }).toBe(0.2);
  await ripristina(app);
});
