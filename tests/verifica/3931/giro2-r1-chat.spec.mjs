// #3931, giro 2: gli esempi delle due segnalazioni, incollati nella chat della home, come arrivano al modello.
import { test, expect } from '../../fixtures/electron.mjs';

test('r1 una tabella incollata nella chat arriva al modello con la sola password coperta, anche dal secondo messaggio', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const home = await openTab('filo://newtab/');
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry });
    globalThis.__chiamate = [];
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => ({ text: '{"text":"","actions":[]}', model: attempts[0].model, provider: attempts[0].provider, usage: {} });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
      const n = globalThis.__chiamate.push(messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n'));
      const text = `Ricevuto ${n}.`;
      try { onDelta && onDelta(text); } catch (_) {}
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [], text, toolCalls: [], finishReason: 'stop' };
    };
  });
  await home.bringToFront();
  const manda = async (testo, n) => {
    await home.locator('#input').fill(testo);
    await home.locator('#sendBtn').click();
    await expect(home.locator('.dash-bubble-filo', { hasText: `Ricevuto ${n}.` })).toBeVisible({ timeout: 20_000 });
    return (await app.evaluate(() => globalThis.__chiamate)).at(-1).slice(-300);
  };
  await manda('ciao', 1);
  const barre = await manda('| Password | Utente |\n|---|---|\n| Nyckel!2024 | mario |', 2);
  expect.soft(barre, '#2765: la password').not.toContain('Nyckel!2024');
  expect.soft(barre, '#2765: il nome utente').toContain('| mario |');
  const csv = await manda('utente;password\nmario.rossi;hunter22\nfine della tabella\nnome;ruolo;altro\nanna;Tulipano!88;x', 3);
  expect.soft(csv, '#2668: la password').not.toContain('hunter22');
  expect.soft(csv, '#2668: il nome utente').toContain('mario.rossi;');
  expect.soft(csv, '#2668: la riga sotto').toContain('nome;ruolo;altro');
});
