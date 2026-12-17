// Verifica #1299, giro 1: una pagina di un sito delicato arriva al modello della chat col solo nome del sito (D43).

import { test, expect } from '../../fixtures/electron.mjs';

async function preparaModello(app, copione) {
  await app.evaluate(async (_e, { copione }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    const s = await globalThis.SN_STORAGE.getSettings();
    const sec = s.security || {};
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      theme: 'light',
      security: { ...sec, pagineDelicate: { ...(sec.pagineDelicate || {}), siti: ['sito-pubblico.test'] } },
    });
    globalThis.__copione = copione.slice();
    globalThis.__chiamate = [];
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages, onDelta }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {} };
      if (!(messages[0] && messages[0].role === 'system' && String(messages[0].content || '').startsWith(C.PROMPTS.filoChatStatic()))) {
        return { ...base, text: '{}', toolCalls: [], finishReason: 'stop' };
      }
      globalThis.__chiamate.push(JSON.parse(JSON.stringify({ messages })));
      const r = globalThis.__copione.shift() || { text: 'ok' };
      try { onDelta && onDelta(r.text); } catch (_) {}
      return { ...base, text: r.text, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
    };
  }, { copione });
}

async function scrivi(home, testo, risposta) {
  await home.locator('#input').fill(testo);
  await home.locator('#sendBtn').click();
  await expect(home.locator('.dash-bubble-filo', { hasText: risposta })).toBeVisible({ timeout: 15_000 });
  await expect(home.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
}

const testo = (m) => (typeof m.content === 'string' ? m.content : (m.content || []).map((p) => p.text || '').join(''));

test('la pagina di un sito delicato arriva al modello col solo nome del sito, senza titolo', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  await preparaModello(app, [{ text: 'Ciao!' }, { text: 'Fatto.' }]);
  const home = await openTab('filo://newtab/');
  await expect(home.locator('#input')).toBeEditable({ timeout: 15_000 });
  await scrivi(home, 'ciao', 'Ciao!');

  const titolo = 'Estratto conto Zebrastrisce';
  const p = await testServer.openReady(openTab, `<!doctype html><title>${titolo}</title><p>saldo</p>`, { pubblico: true });
  await expect(p).toHaveTitle(titolo);
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_IL_FILO.pagine()).length), { timeout: 20_000 }).toBeGreaterThan(0);
  await home.bringToFront();
  await scrivi(home, 'cosa ho guardato?', 'Fatto.');
  const chiamate = await app.evaluate(() => globalThis.__chiamate);
  const ultima = chiamate[chiamate.length - 1];
  const tutto = ultima.messages.map(testo).join('\n');
  expect(testo(ultima.messages.at(-1))).toMatch(/sito-pubblico\.test: 1 pagina \(delicata: qui solo il sito\)/);
  expect(tutto).not.toContain('Zebrastrisce');
});

test('una pagina aperta in incognito non arriva al modello, né dalla chat normale né da quella in incognito', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150_000);
  await preparaModello(app, [{ text: 'Ciao!' }, { text: 'Fatto.' }, { text: 'Fatto incognito.' }]);
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ security: { ...(await globalThis.SN_STORAGE.getSettings()).security, pagineDelicate: { siti: [] } } }));
  const home = await openTab('filo://newtab/');
  await expect(home.locator('#input')).toBeEditable({ timeout: 15_000 });
  await scrivi(home, 'ciao', 'Ciao!');

  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoIncognito && w._filoTabs)), { timeout: 10_000 }).toBe(true);
  const segreta = testServer.html('<!doctype html><title>Gufo Incognito Marmellata</title><p>x</p>', { pubblico: true });
  await app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs.openTab(u), segreta);
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_IL_FILO.pagine(null, { incognito: true })).map((p) => p.titolo)), { timeout: 20_000 })
    .toContain('Gufo Incognito Marmellata');

  await home.bringToFront();
  await scrivi(home, 'cosa ho guardato?', 'Fatto.');
  let chiamate = await app.evaluate(() => globalThis.__chiamate);
  expect(chiamate[chiamate.length - 1].messages.map(testo).join('\n')).not.toContain('Gufo Incognito');

  await expect.poll(() => app.evaluate(async ({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito && x._filoTabs);
    const t = w && w._filoTabs.tabs.find((tt) => tt.view.webContents.getURL().startsWith('filo://newtab'));
    if (!t) { if (w) w._filoTabs.openTab('filo://newtab/'); return false; }
    try { await t.view.webContents.executeJavaScript('window.__homeIncognito = 1'); return true; } catch (_) { return false; }
  }), { timeout: 20_000 }).toBe(true);
  let homeInc = null;
  await expect.poll(async () => {
    for (const w of app.windows()) {
      try { if (await w.evaluate(() => window.__homeIncognito === 1)) { homeInc = w; return true; } } catch (_) {}
    }
    return false;
  }, { timeout: 20_000 }).toBe(true);
  await expect(homeInc.locator('#input')).toBeEditable({ timeout: 15_000 });
  await scrivi(homeInc, 'cosa ho guardato in incognito?', 'Fatto incognito.');
  chiamate = await app.evaluate(() => globalThis.__chiamate);
  const ultima = chiamate[chiamate.length - 1].messages;
  expect(testo(ultima.at(-1))).toContain('cosa ho guardato in incognito?');
  expect(testo(ultima.at(-1))).not.toContain('Pagine aperte dal messaggio prima');
  expect(testo(ultima.at(-1))).not.toContain('Gufo Incognito');
});
