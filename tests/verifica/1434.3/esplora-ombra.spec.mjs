// Esplorazione: «taglia» chiesto a Filo con la selezione in un campo dentro un componente (shadow DOM).

import { test, expect } from '../../fixtures/electron.mjs';
import { paginaDellAiuto } from '../../helpers/riquadri.mjs';

const appunti = (app) => app.evaluate(({ clipboard }) => clipboard.readText());

const PAGINA = `<!doctype html><html><head><title>Ombra</title></head><body style="margin:0;padding:40px">
  <div id="host"></div>
  <script>
    const r = document.getElementById('host').attachShadow({ mode: 'open' });
    r.innerHTML = '<textarea id="area" style="width:300px;height:50px">tieni taglia questo resta</textarea>';
  </script>
  </body></html>`;

test('esplora: taglia chiesto a Filo in un campo dentro un componente', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await testServer.openReady(openTab, PAGINA);
  await app.evaluate(({ clipboard }) => clipboard.writeText('come prima'));
  await page.evaluate(() => {
    const a = document.getElementById('host').shadowRoot.getElementById('area');
    a.focus();
    const i = a.value.indexOf('taglia questo');
    a.setSelectionRange(i, i + 'taglia questo'.length);
  });
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.HELP]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const risposta = async ({ attempts }) => ({
      model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop',
      text: JSON.stringify({ action: 'page', page: { op: 'cut', text: 'taglia questo' }, text: 'Ecco.', status: 'done' }),
    });
    globalThis.SN_PROVIDERS.completeWithFallback = risposta;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = risposta;
  });
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await shell.evaluate((tabId) => window.filoShell.tabs.help(tabId), id);
  const aiuto = await paginaDellAiuto(app, page);
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 8_000 });
  await aiuto.fill('.sn-sidebar-input textarea', 'taglia');
  await aiuto.press('.sn-sidebar-input textarea', 'Enter');
  await expect.poll(() => appunti(app), { timeout: 20_000 }).toBe('taglia questo');
  expect(await page.evaluate(() => document.getElementById('host').shadowRoot.getElementById('area').value)).toBe('tieni  resta');
});
