// #2363 giro 1, rilievo 1: dalla chat della home l'utente parla di un'altra schermata di Filo, aperta in una scheda
// dietro. L'assistente deve poterla guardare davvero, con l'impostazione spenta (pagina di Filo) e accesa.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';

async function occhio(app) {
  await app.evaluate(({ nativeImage }) => {
    globalThis.__v_occhio = [];
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const parti = (messages || []).flatMap((m) => (Array.isArray(m.content) ? m.content : []));
      const img = parti.find((p) => p && p.type === 'image_url');
      if (img) {
        const ni = nativeImage.createFromDataURL(img.image_url.url);
        const { width, height } = ni.getSize();
        const b = ni.toBitmap();
        const i = ((Math.floor(height / 2) * width) + Math.floor(width / 2)) * 4;
        globalThis.__v_occhio.push({ colore: [b[i + 2], b[i + 1], b[i]], domanda: parti.filter((p) => p.type === 'text').map((p) => p.text).join('\n') });
      }
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, finishReason: 'stop', text: img ? 'VISTA-OK pagina verde' : 'niente' };
    };
  });
}

async function chat(app, giri, acceso) {
  await app.evaluate(async (_e, { g, acceso: on }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.DESCRIBE_IMAGE]: 'glm' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      schermo: { guarda: on },
    });
    globalThis.__v_chat = [];
    let n = 0;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, onToolCall }) => {
      globalThis.__v_chat.push(JSON.stringify(messages));
      const giro = g[Math.min(n, g.length - 1)];
      n += 1;
      const calls = giro.toolCalls || [];
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (giro.text) { try { onDelta && onDelta(giro.text); } catch (_) {} }
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: giro.text || '', toolCalls: calls, reasoningDetails: [], finishReason: calls.length ? 'tool_calls' : 'stop' };
    };
  }, { g: giri, acceso });
}

const vedi = (id, args) => ({ toolCalls: [{ id, name: 'VEDI_SCHERMO', arguments: JSON.stringify(args) }] });

for (const acceso of [false, true]) {
  test(`r1 una scheda di Filo dietro la home si guarda, impostazione ${acceso ? 'accesa' : 'spenta'}`, async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    await occhio(app);
    const url = testServer.html('<title>Ricetta della pasta</title><body style="margin:0;background:#12ab34;height:100vh"></body>');
    await openTab(url);
    await app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      tm.activate(tm.tabs.find((t) => /^filo:\/\/newtab/.test(String(t.url))).id);
    });
    await chat(app, [vedi('v1', { finestra: 'Ricetta della pasta', domanda: 'com\'è fatta' }), { text: 'FINE' }], acceso);
    const page = await home(app);
    await chiedi(page, 'guarda la scheda della ricetta: com\'è fatta?');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'FINE' })).toBeVisible({ timeout: 30_000 });
    const c = await app.evaluate(() => globalThis.__v_chat);
    // L'esito che torna all'assistente non lo manda ad accendere un'impostazione che non servirebbe.
    expect(c[1]).not.toContain('guarda_schermo');
    // Al modello che vede arriva la scheda della ricetta (verde), e la sua lettura torna all'assistente.
    const viste = await app.evaluate(() => globalThis.__v_occhio);
    expect(viste).toHaveLength(1);
    expect(viste[0].colore.every((x, k) => Math.abs(x - [0x12, 0xab, 0x34][k]) < 24)).toBe(true);
    expect(c[1]).toContain('VISTA-OK');
  });
}
