// La riga «fermato» sotto la risposta: dice quale cosa non è stata fatta (r4), e l'icona sta sulla riga del testo anche
// quando il motivo è lungo (r6).
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const usa = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });

async function fermato(app, page, motivo) {
  const contratto = join(cartellaInCasa('filo-riga-'), 'contratto-affitto.pdf');
  writeFileSync(contratto, 'contenuto');
  await expect.poll(() => app.evaluate(() => Boolean(globalThis.SN_HANDLE_FILO_CHAT)), { timeout: 15_000 }).toBe(true);
  await app.evaluate(async (_e, { giri, motivo }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.GUARDIANO]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    let n = 0;
    const testoDi = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content || ''));
    const finto = async ({ attempts, messages, onDelta, onToolCall }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      const sistema = testoDi(messages[0]);
      if (sistema.startsWith('Sei il guardiano di Filo')) return { ...base, text: JSON.stringify({ esito: 'blocca', motivo }) };
      if (!sistema.startsWith(C.PROMPTS.filoChatStatic())) return { ...base, text: '{}' };
      const giro = giri[Math.min(n++, giri.length - 1)];
      const toolCalls = giro.toolCalls || [];
      for (const c of toolCalls) onToolCall?.({ id: c.id, name: c.name });
      if (giro.text) onDelta?.(giro.text);
      return { ...base, text: giro.text || '', toolCalls, finishReason: toolCalls.length ? 'tool_calls' : 'stop' };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, { giri: [{ toolCalls: [usa('a', 'ELIMINA_FILE', { percorsi: [contratto] })] }, { text: 'Ho finito.' }], motivo });
  await chiedi(page, 'butta le due fatture doppie');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ho finito.' })).toBeVisible({ timeout: 30_000 });
  const riga = page.locator('.dash-ricordi .dash-imparato');
  await expect(riga).toHaveCount(1);
  return riga;
}

test('r4 la riga fermata nomina il file non cestinato', async ({ app }) => {
  const page = await home(app);
  const riga = await fermato(app, page, 'Non me l\'avevi chiesto.');
  await expect(riga).toContainText('contratto-affitto.pdf');
});

test('r6 con un motivo lungo l\'icona resta sulla riga del testo', async ({ app }) => {
  const page = await home(app);
  const riga = await fermato(app, page, 'Il contratto d\'affitto non me l\'avevi chiesto: avevi parlato soltanto delle due fatture doppie che stanno in Download.');
  const { icona, testo } = await riga.evaluate((el) => ({ icona: el.children[0].getBoundingClientRect().bottom, testo: el.children[1].getBoundingClientRect().top }));
  await page.screenshot({ path: 'tests/.shots/r6-riga-lunga.png' });
  expect(testo, 'il testo comincia sotto l\'icona').toBeLessThan(icona);
});

test('esplora: tasto destro sulla riga', async ({ app }) => {
  const page = await home(app);
  const riga = await fermato(app, page, 'Non me l\'avevi chiesto.');
  await riga.locator('> *').nth(1).click({ button: 'right' });
  await expect(menuDi(page).voce('Copia il testo').first()).toBeVisible({ timeout: 8000 });
});
