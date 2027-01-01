// #4500, giro 1, rilievo 4 — «Salva» premuto mentre il guardiano riguarda un ricordo in attesa: se poi il guardiano dice
// no, riga e memoria devono dire la stessa cosa.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';

const ricordo = (id, testo) => ({ id, name: 'SALVA_LEZIONE', arguments: JSON.stringify({ testo }) });
const memoria = (app) => app.evaluate(async () => JSON.stringify(await globalThis.SN_FILO_MEMORY.getMemory()));

test('r4 — il ricordo salvato a mano durante il giudizio resta salvato, e la riga lo dice', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.GUARDIANO]: 'deepseek-flash' },
    });
    Object.assign(globalThis, { __giri: [], __muto: true, __lento: 0 });
    const t = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content || ''));
    const finto = async ({ attempts, messages, onDelta }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      const sistema = t(messages[0]);
      if (sistema.startsWith('Sei il guardiano di Filo')) {
        if (globalThis.__muto) throw new Error('503 fornitore giù');
        const chiesta = t(messages.at(-1));
        if (!chiesta.slice(chiesta.indexOf('AZIONE DA GIUDICARE')).includes('gatto')) return { ...base, text: '{"esito":"passa","motivo":""}' };
        globalThis.__lento += 1;
        await new Promise((r) => setTimeout(r, 5000));
        globalThis.__lento = -1;
        return { ...base, text: '{"esito":"blocca","motivo":"Non l\'hai detto tu."}' };
      }
      if (!sistema.startsWith(C.PROMPTS.filoChatStatic())) return { ...base, text: '{}' };
      const giro = globalThis.__giri.shift() || { text: 'Fine.' };
      if (giro.text && onDelta) onDelta(giro.text);
      return { ...base, text: giro.text || '', toolCalls: giro.toolCalls || [], finishReason: giro.toolCalls ? 'tool_calls' : 'stop' };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  });
  const giri = (g) => app.evaluate((_e, x) => { globalThis.__giri = x; }, g);

  await giri([{ toolCalls: [ricordo('1', 'Ha un gatto')] }, { text: 'Uno.' }]);
  await chiedi(page, 'ho un gatto');
  const riga = page.locator('.dash-imparato', { hasText: 'Ha un gatto' });
  await expect(riga).toContainText('Da controllare', { timeout: 30_000 });

  // Il guardiano torna: un ricordo nuovo passa, e quello in attesa va di nuovo in esame.
  await app.evaluate(() => { globalThis.__muto = false; });
  await giri([{ toolCalls: [ricordo('2', 'Vive a Bari')] }, { text: 'Due.' }]);
  await chiedi(page, 'vivo a Bari');
  await expect.poll(() => app.evaluate(() => globalThis.__lento), { timeout: 30_000 }).toBe(1);
  await riga.getByRole('button', { name: 'Salva' }).click();
  await expect.poll(() => memoria(app)).toContain('Ha un gatto');
  await expect.poll(() => app.evaluate(() => globalThis.__lento), { timeout: 15_000 }).toBe(-1);
  await page.waitForTimeout(1500);

  expect(await memoria(app)).toContain('Ha un gatto');
  await expect(page.locator('.dash-imparato', { hasText: 'Ho imparato: Ha un gatto' })).toBeVisible();
  await expect(page.locator('.dash-imparato', { hasText: 'Un ricordo non è stato salvato' })).toHaveCount(0);
});
