// #2678.19, giro 1 — cosa legge il modello di un messaggio scritto in chat che parla di cambiare una password.

import { test, expect } from '../../fixtures/electron.mjs';

async function cosaLegge(app, home, frase) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__chiamate = [];
    const base = (attempts) => ({ model: attempts[0].model, provider: attempts[0].provider, usage: {} });
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => ({ ...base(attempts), text: JSON.stringify({ text: '', actions: [] }) });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
      globalThis.__chiamate.push(messages.filter((m) => m.role === 'user').map((m) => JSON.stringify(m.content)).join('\n'));
      try { onDelta && onDelta('Va bene.'); } catch (_) {}
      return { ...base(attempts), text: 'Va bene.', reasoningDetails: [], toolCalls: [], finishReason: 'stop' };
    };
  });
  await home.bringToFront();
  await home.locator('#input').fill(frase);
  await home.locator('#sendBtn').click();
  await expect(home.locator('.dash-bubble-filo', { hasText: 'Va bene.' }).last()).toBeVisible({ timeout: 20_000 });
  return app.evaluate(() => globalThis.__chiamate.join('\n'));
}

const DOVE = [
  ['devo cambiare la password in PayPal, come faccio?', 'PayPal'],
  ['non riesco a impostare la password in WhatsApp', 'WhatsApp'],
  ['metti una password a contratto.pdf', 'contratto.pdf'],
  ['aggiorna la password in config.js', 'config.js'],
];

for (const [frase, resta] of DOVE) {
  test(`r1 il posto dove si cambia la password arriva al modello: «${frase}»`, async ({ app, openTab }) => {
    test.setTimeout(60_000);
    const letto = await cosaLegge(app, await openTab('filo://newtab/'), frase);
    expect(letto).toContain(resta);
  });
}

test('esplorazione: la password nuova non arriva al modello', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const letto = await cosaLegge(app, await openTab('filo://newtab/'), 'cambia la password di Netflix in Mela!Verde77');
  expect(letto).toContain('cambia la password di Netflix in [dato riservato]');
  expect(letto).not.toContain('Mela!Verde77');
});
