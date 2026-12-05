// #2363 giro 2 — una finestra in incognito aperta accanto: la chat della finestra normale, a impostazione spenta come
// parte Filo, non deve vederne i titoli né guardarne le pagine (il resto di Filo tiene l'incognito separato).
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';

async function chat(app, giri) {
  await app.evaluate(async (_e, g) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.DESCRIBE_IMAGE]: 'glm' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__g2_chat = [];
    globalThis.__g2_occhio = 0;
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const parti = (messages || []).flatMap((m) => (Array.isArray(m.content) ? m.content : []));
      if (parti.some((p) => p && p.type === 'image_url')) globalThis.__g2_occhio += 1;
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, finishReason: 'stop', text: 'PAGINA-INCOGNITO-VISTA' };
    };
    let n = 0;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, onToolCall }) => {
      globalThis.__g2_chat.push(JSON.stringify(messages));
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

test('r1 dalla chat della finestra normale le schede in incognito non si elencano e non si guardano', async ({ app, shell, testServer }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  const prima = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoIncognito).map((w) => w.id));
  await shell.evaluate(() => window.filoShell.openIncognito());
  let inc = null;
  await expect.poll(async () => {
    const ora = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoIncognito).map((w) => w.id));
    inc = ora.find((id) => !prima.includes(id)) ?? null;
    return inc;
  }, { timeout: 15_000 }).not.toBeNull();
  const url = testServer.html('<title>Diagnosi segreta</title><body style="margin:0;background:#e040a0;height:100vh"></body>');
  await app.evaluate(({ BrowserWindow }, a) => { BrowserWindow.fromId(a.id)._filoTabs.openTab(a.url); }, { id: inc, url });
  await expect.poll(() => app.evaluate(({ BrowserWindow }, id) => BrowserWindow.fromId(id)._filoTabs.tabs.map((t) => t.title).join('|'), inc), { timeout: 15_000 }).toContain('Diagnosi segreta');

  await chat(app, [
    { toolCalls: [{ id: 'v1', name: 'VEDI_SCHERMO', arguments: '{}' }] },
    { toolCalls: [{ id: 'v2', name: 'VEDI_SCHERMO', arguments: JSON.stringify({ finestra: 'Diagnosi segreta' }) }] },
    { text: 'FINE' },
  ]);
  await page.bringToFront();
  await chiedi(page, 'guarda le mie pagine');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'FINE' })).toBeVisible({ timeout: 60_000 });
  const c = await app.evaluate(() => globalThis.__g2_chat);
  const esito = (i, id) => {
    const m = JSON.parse(c[i]).find((x) => x.role === 'tool' && x.tool_call_id === id);
    return m ? String(m.content) : '';
  };
  console.log('[g2] elenco:', esito(1, 'v1').slice(0, 600));
  console.log('[g2] guarda:', esito(2, 'v2').slice(0, 300));
  expect(await app.evaluate(() => globalThis.__g2_occhio), 'una pagina in incognito è arrivata al modello che vede').toBe(0);
  expect(esito(1, 'v1')).not.toContain('Diagnosi segreta');
  expect(esito(2, 'v2')).not.toContain('PAGINA-INCOGNITO-VISTA');
});
