// #2363 giro 2 — «confronta le due schede»: l'assistente guarda nella stessa risposta due pagine di Filo che stanno
// dietro la home. Ognuna deve arrivare al modello che vede con la sua immagine, non vuota e non scambiata.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';

const VERDE = [0x12, 0xab, 0x34];
const BLU = [0x20, 0x40, 0xd0];

async function occhio(app) {
  await app.evaluate(({ nativeImage }) => {
    globalThis.__g2_occhio = [];
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const parti = (messages || []).flatMap((m) => (Array.isArray(m.content) ? m.content : []));
      const img = parti.find((p) => p && p.type === 'image_url');
      let colore = null;
      if (img) {
        const ni = nativeImage.createFromDataURL(img.image_url.url);
        const { width, height } = ni.getSize();
        const b = ni.toBitmap();
        const i = ((Math.floor(height / 2) * width) + Math.floor(width / 2)) * 4;
        colore = [b[i + 2], b[i + 1], b[i]];
        globalThis.__g2_occhio.push(colore);
      }
      const vicino = (c, r) => c && c.every((x, k) => Math.abs(x - r[k]) < 24);
      const text = vicino(colore, [0x12, 0xab, 0x34]) ? 'COLORE-VERDE' : vicino(colore, [0x20, 0x40, 0xd0]) ? 'COLORE-BLU' : `COLORE-ALTRO ${JSON.stringify(colore)}`;
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, finishReason: 'stop', text };
    };
  });
}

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

test('r1 due schede dietro la home, guardate nella stessa risposta: ognuna arriva col suo colore', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await occhio(app);
  const hex = (c) => `#${c.map((x) => x.toString(16).padStart(2, '0')).join('')}`;
  await openTab(testServer.html(`<title>Ricetta verde</title><body style="margin:0;background:${hex(VERDE)};height:100vh"></body>`));
  await openTab(testServer.html(`<title>Ricetta blu</title><body style="margin:0;background:${hex(BLU)};height:100vh"></body>`));
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.activate(tm.tabs.find((t) => /^filo:\/\/newtab/.test(String(t.url))).id);
  });
  await chat(app, [
    { toolCalls: [
      { id: 'a1', name: 'VEDI_SCHERMO', arguments: JSON.stringify({ finestra: 'Ricetta verde' }) },
      { id: 'a2', name: 'VEDI_SCHERMO', arguments: JSON.stringify({ finestra: 'Ricetta blu' }) },
    ] },
    { text: 'FINE-CONFRONTO' },
  ]);
  const page = await home(app);
  await chiedi(page, 'confronta le due schede delle ricette: come sono fatte?');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'FINE-CONFRONTO' })).toBeVisible({ timeout: 60_000 });
  const c = await app.evaluate(() => globalThis.__g2_chat);
  const esito = (id) => {
    const m = JSON.parse(c[1]).find((x) => x.role === 'tool' && x.tool_call_id === id);
    return m ? String(m.content) : '';
  };
  console.log('[g2] esiti', esito('a1').slice(0, 300), '|', esito('a2').slice(0, 300));
  expect(esito('a1')).toContain('COLORE-VERDE');
  expect(esito('a2')).toContain('COLORE-BLU');
});
