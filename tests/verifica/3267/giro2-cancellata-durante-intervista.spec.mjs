// #3267 dopo il riallineamento: la riga cancellata per sempre (#3267) e l'intervista rifatta che vede solo la sua
// conversazione (#2536.2) passano dalla stessa funzione. Qui valgono insieme, nell'intervista e nella chat di prima.

import { test, expect } from '../../fixtures/electron.mjs';
import { clickConfirm } from '../../helpers/confirm.mjs';

const RIGA = 'Ama il jazz degli anni cinquanta';
const ALTRA = 'Beve solo tè verde';

async function newtabPage(app, i = 0) {
  const tutte = () => app.windows().filter((w) => w.url().startsWith('filo://newtab'));
  await expect.poll(() => tutte().length, { timeout: 20_000 }).toBeGreaterThan(i);
  await tutte()[i].waitForLoadState('domcontentloaded');
  return tutte()[i];
}

async function configura(app, giri) {
  await app.evaluate(async (_e, g) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    let n = 0;
    globalThis.__visti = [];
    const rispondi = async ({ attempts, messages, onDelta, onToolCall }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      if (!JSON.stringify((messages || [])[0] || '').includes('Sei Filo, l\'assistente dentro il browser Filo')) return { ...base, text: 'NIENTE', toolCalls: [], finishReason: 'stop' };
      globalThis.__visti.push(JSON.stringify(messages));
      const giro = g[Math.min(n, g.length - 1)];
      n += 1;
      const calls = giro.toolCalls || [];
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (giro.text) { try { onDelta && onDelta(giro.text); } catch (_) {} }
      return { ...base, text: giro.text || '', toolCalls: calls, finishReason: calls.length ? 'tool_calls' : 'stop' };
    };
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = rispondi;
    globalThis.SN_PROVIDERS.completeWithFallback = rispondi;
  }, giri);
}

const leggi = (id) => ({ toolCalls: [{ id, name: 'LEGGI_MEMORIA', arguments: '{}' }] });

async function manda(app, page, testo, risposta) {
  await app.evaluate(() => { globalThis.__visti = []; });
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-bubble-filo', { hasText: risposta }).last()).toBeVisible({ timeout: 30_000 });
  return app.evaluate(() => globalThis.__visti.join('\n'));
}

test('riletta nell’intervista rifatta e cancellata dal quaderno, la riga non torna né lì né nella chat di prima; l’intervista resta senza le altre chat', async ({ app, shell, openTab }) => {
  test.setTimeout(150_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 20_000 });
  const prima = await newtabPage(app);
  await configura(app, [
    leggi('l1'), { text: 'Risposta uno.' },
    leggi('l2'), { text: 'Risposta due.' },
    { text: 'Risposta tre.' },
    { text: 'Risposta quattro.' },
  ]);
  await app.evaluate(async (_e, { riga, altra }) => {
    await globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: 'Si chiama Marta', PREFERENZE: `${riga}\n${altra}` });
  }, { riga: RIGA, altra: ALTRA });

  expect(await manda(app, prima, 'per il catasto, cosa sai di me?', 'Risposta uno.')).toContain(RIGA);

  const prefs = await openTab('filo://preferences/preferences.html');
  await prefs.locator('#restartOnboarding').click();
  const intervista = await newtabPage(app, 1);
  await expect(intervista.locator('body')).toHaveAttribute('data-state', 'thread', { timeout: 15_000 });
  const letta = await manda(app, intervista, 'cosa ti ricordi già di me?', 'Risposta due.');
  expect(letta, 'l’intervista rilegge la memoria se gliela si chiede').toContain(RIGA);
  expect(letta, 'è davvero il turno dell’intervista').toContain('DA SCOPRIRE');
  expect(letta, 'la chat di prima resta fuori').not.toContain('catasto');

  const quaderno = await openTab('filo://quaderno/quaderno.html');
  const riga = () => quaderno.locator('.qd-riga').filter({ has: quaderno.locator('.qd-testo', { hasText: RIGA }) });
  await riga().hover();
  await riga().locator('.qd-tasto[aria-label="Togli dalla memoria"]').click();
  await quaderno.locator('.qd-nascoste').evaluate((d) => { d.open = true; });
  await riga().hover();
  await quaderno.locator('.qd-gruppo[data-gruppo="nascoste"] .qd-tasto[aria-label="Cancella per sempre"]').click();
  await clickConfirm(quaderno, 'ok');
  await expect(quaderno.locator('.qd-gruppo[data-gruppo="nascoste"]')).toHaveCount(0, { timeout: 5_000 });

  const dopo = await manda(app, intervista, 'dammi del tu', 'Risposta tre.');
  expect(dopo).toContain('DA SCOPRIRE');
  expect(dopo, 'cancellata: nell’intervista non torna').not.toContain('jazz');
  expect(dopo, 'il resto della rilettura resta').toContain(ALTRA);
  expect(dopo, 'la chat di prima resta fuori').not.toContain('catasto');

  await shell.locator('.tab').first().click();
  const fuori = await manda(app, prima, 'e il bagno?', 'Risposta quattro.');
  expect(fuori).not.toContain('DA SCOPRIRE');
  expect(fuori, 'cancellata: nemmeno nella chat di prima').not.toContain('jazz');
  expect(fuori).toContain(ALTRA);
  expect(fuori, 'la chat di prima ha la sua storia').toContain('catasto');
});
