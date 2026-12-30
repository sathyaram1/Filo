import { test, expect } from '../../fixtures/electron.mjs';
import { paginaDellAiuto } from '../../helpers/riquadri.mjs';
import { turnoDellAiuto } from '../../helpers/turniDellAiuto.mjs';

for (const n of [20_000, 50_000, 100_000]) {
  test(`r1 con ${n} righe vuote in una casella della pagina l’Aiuto risponde e la pagina non si ferma`, async ({ app, shell, openTab, testServer }) => {
    test.setTimeout(180_000);
    const page = await testServer.openReady(openTab, `<!doctype html><title>Nota</title><body><h1>Nota</h1><textarea id="c" name="nota"></textarea><button>Vai</button>
    <script>document.getElementById('c').value = 'inizio' + '\\n'.repeat(${n}) + 'fine';
      window.__fermo = 0; let p = performance.now(); setInterval(() => { const o = performance.now(); window.__fermo = Math.max(window.__fermo, o - p); p = o; }, 20);</script></body>`);
    await app.evaluate(async () => {
      const C = globalThis.SN_CONST;
      await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { [C.ACTIONS.HELP]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry });
      globalThis.__visti = [];
      const f = async ({ attempts, messages }) => { globalThis.__visti.push(JSON.parse(JSON.stringify(messages))); return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: '{"text":"Premi.","status":"done"}' }; };
      globalThis.SN_PROVIDERS.completeWithFallback = f; globalThis.SN_PROVIDERS.streamCompleteWithFallback = f;
    });
    const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
    await shell.evaluate((t) => window.filoShell.tabs.help(t), id);
    const aiuto = await paginaDellAiuto(app, page);
    await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 60_000 });
    await aiuto.fill('.sn-sidebar-input textarea', 'aiutami col modulo');
    await aiuto.press('.sn-sidebar-input textarea', 'Enter');
    let esito = 'risponde';
    try { await turnoDellAiuto(app, 'aiutami col modulo'); } catch (_) { esito = 'non risponde in 20 secondi'; }
    const fermo = await page.evaluate(() => window.__fermo);
    console.log(`RIGHE ${n}: ${esito}, pagina ferma ${Math.round(fermo)} ms`);
    expect(esito).toBe('risponde');
    expect(fermo).toBeLessThan(2000);
  });
}
