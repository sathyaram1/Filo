// #1921.2 — chiedendo in chat le impostazioni dei modelli, l'esito che arriva al modello porta nomi leggibili.
import { test, expect } from '../../fixtures/electron.mjs';

const CODICE = /=>|\$\{|function\s*\(|\[object |undefined|etichettaFunzione/;

test('la lettura delle impostazioni sui modelli porta nomi, mai codice', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  let chat;
  await expect.poll(() => { chat = app.windows().find((w) => w.url().startsWith('filo://newtab')); return !!chat; }).toBe(true);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
  });
  const chiedi = async (testo, cerca) => {
    await app.evaluate((_e, c) => {
      let n = 0;
      globalThis.__esito = '';
      globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, onToolCall }) => {
        n += 1;
        const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
        if (n === 1) {
          onToolCall?.({ id: 'l1', name: 'LEGGI_IMPOSTAZIONI' });
          return { ...base, text: '', finishReason: 'tool_calls', toolCalls: [{ id: 'l1', name: 'LEGGI_IMPOSTAZIONI', arguments: JSON.stringify({ cerca: c }) }] };
        }
        globalThis.__esito = String([...messages].reverse().find((m) => m.role === 'tool')?.content || '');
        const riga = globalThis.__esito.split('\n').find((r) => /^- .*modell/i.test(r)) || 'niente';
        onDelta?.(riga);
        return { ...base, text: riga, finishReason: 'stop', toolCalls: [] };
      };
    }, cerca);
    await chat.bringToFront();
    await chat.locator('#input').fill(testo);
    await chat.locator('#sendBtn').click();
    await expect.poll(() => app.evaluate(() => globalThis.__esito), { timeout: 15_000 }).not.toBe('');
    await expect(chat.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    return app.evaluate(() => globalThis.__esito);
  };
  for (const cerca of ['modelli', 'modello', 'modello scelto per una funzione', '']) {
    const esito = await chiedi(`quali impostazioni ci sono sui modelli? ${cerca}`, cerca);
    const righe = esito.split('\n').filter((r) => r.startsWith('- '));
    expect(righe.length, `nessuna riga per «${cerca}»`).toBeGreaterThan(0);
    expect(righe.some((r) => /modell/i.test(r)), `nessuna riga sui modelli per «${cerca}»`).toBe(true);
    for (const r of righe) expect(r).not.toMatch(CODICE);
    // Il nome non è nemmeno il percorso interno.
    for (const r of righe) expect(r.split(':')[0]).not.toMatch(/^- [a-zA-Z]+\.[\w.*]+$/);
    console.log(`\n### ${cerca}\n${righe.filter((r) => cerca || /modell/i.test(r)).map((r) => r.slice(0, 260)).join('\n')}`);
  }
  await expect(chat.locator('body')).not.toContainText('(k) =>');
});
