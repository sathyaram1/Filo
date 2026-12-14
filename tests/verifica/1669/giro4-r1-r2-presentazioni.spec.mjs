// #1669 giro 4 — r1: chi si presenta dopo un saluto rivolto a Filo («ciao filo, sono luca») tiene il nome nella
// proposta, mentre «Sono felice di…» con l'account Felice diventa «sono l'utente di…»; r2: la memoria che scrive
// «Preferisce farsi chiamare Luca» non fa riconoscere il nome.

import { test, expect } from '../../fixtures/electron.mjs';

async function newtabPage(app) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const win = app.windows().find((w) => w.url().startsWith('filo://newtab'));
    if (win) { await win.waitForLoadState('domcontentloaded'); return win; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('newtab non trovata');
}

async function proposta({ app, shell }, memoria, messaggio) {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await expect(page.locator('#input')).toBeVisible();
  await app.evaluate(async (_e, mem) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.SN_FEEDBACK.submit = async () => ({ id: 'fb-test' });
    await globalThis.SN_FILO_MEMORY.setMemory(mem);
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta }) => {
      const text = JSON.stringify({ text: 'Non ho accesso al saldo dei crediti: lo trovi in Opzioni, alla voce Crediti e consumi.', actions: [] });
      try { onDelta && onDelta(text); } catch (_) {}
      return { text, model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  }, memoria);
  await page.evaluate(() => {
    window.__confirmSeen = [];
    window.SN_CONFIRM_UI = {
      confirm: async (opts) => { window.__confirmSeen.push(opts && opts.text); return true; },
      confirmTyped: async (opts) => { window.__confirmSeen.push(opts && opts.text); return true; },
    };
  });
  await page.locator('#input').fill(messaggio);
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-bubble-actions .dash-action-btn-primary', { hasText: /Inviare questo feedback/i })).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => page.evaluate(() => (window.__confirmSeen || []).join('\n')), { timeout: 10_000 }).toMatch(/crediti/i);
  return page.evaluate(() => window.__confirmSeen.join('\n'));
}

test('r1 chi saluta Filo e poi si presenta col nome in minuscolo non lo ritrova nella segnalazione', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const visto = await proposta({ app, shell }, { PROFILO: 'L\'utente si chiama Luca Moretti e lavora come grafico.', PREFERENZE: '' },
    'ciao filo, sono luca, quanti crediti ho?');
  expect(visto).not.toMatch(/luca|moretti/i);
});

test('r1 con l\'account Felice, «Sono felice di…» resta com\'è nella segnalazione', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const visto = await proposta({ app, shell }, { PROFILO: 'L\'utente si chiama Felice Moretti e lavora come grafico.', PREFERENZE: '' },
    'Sono felice di usare Filo ma quanti crediti ho?');
  expect(visto).toMatch(/Sono felice di usare Filo/i);
});

test('r2 il nome che la memoria ricorda come «farsi chiamare» non arriva nella segnalazione', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const visto = await proposta({ app, shell }, { PROFILO: 'Lavora come grafico.', PREFERENZE: 'Preferisce farsi chiamare Luca.' },
    'Ciao, sono Luca. Quanti crediti ho?');
  expect(visto).not.toMatch(/luca/i);
});
