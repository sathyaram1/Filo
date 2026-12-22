// Verifica #3445 giro 1: Spiega su Claude Opus 5.5 col ragionamento spento, col testo del rifiuto scritto nella guida
// di Anthropic («"thinking.type.disabled" is not supported for this model.»), passato dal router in metadata.raw.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const MODELLO = 'anthropic/claude-opus-5.5';
const VOCE = { provider: 'openrouter', model: MODELLO, weights: 'closed', reasoning: 'off' };
const RIFIUTO = JSON.stringify({
  error: {
    message: 'Provider returned error', code: 400,
    metadata: { raw: JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: '"thinking.type.disabled" is not supported for this model.' } }), provider_name: 'Amazon Bedrock' },
  },
  user_id: 'user_x',
});

async function routerFinto(app) {
  await app.evaluate(async (_e, { rifiuto, voce }) => {
    const C = globalThis.SN_CONST;
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, openWeightsOnly: false, apiKeys: { openrouter: 'k-test' },
      modelRegistry: { ...T.registry, opus: voce }, models: { ...T.models, [C.ACTIONS.EXPLAIN]: 'opus' },
    });
    globalThis.__ragionamenti = [];
    const vero = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      const u = String(url);
      if (/openrouter\.ai\/api\/v1\/models\/.+\/endpoints$/.test(u)) {
        const endpoints = [{ provider_name: 'Amazon Bedrock', tag: 'amazon-bedrock', supported_parameters: ['max_tokens', 'reasoning', 'tools'], max_completion_tokens: 65536 }];
        return new Response(JSON.stringify({ data: { endpoints } }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (!u.includes('openrouter.ai/api/v1/chat/completions')) return vero(url, init);
      const body = JSON.parse(init.body);
      if (body.model === voce.model) globalThis.__ragionamenti.push(body.reasoning || null);
      if (body.reasoning && body.reasoning.enabled === false) return new Response(rifiuto, { status: 400, headers: { 'content-type': 'application/json' } });
      if (body.stream) {
        const sse = `data: ${JSON.stringify({ provider: 'Amazon Bedrock', choices: [{ delta: { content: 'Spiegazione di Opus.' }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`;
        return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } });
      }
      return new Response(JSON.stringify({ provider: 'Amazon Bedrock', choices: [{ message: { content: 'Spiegazione di Opus.' }, finish_reason: 'stop' }], usage: {} }), { status: 200, headers: { 'content-type': 'application/json' } });
    };
  }, { rifiuto: RIFIUTO, voce: VOCE });
}
const ragionamenti = (app) => app.evaluate(() => globalThis.__ragionamenti);

async function seleziona(page, da, a) {
  await page.evaluate(([da, a]) => {
    const n = document.querySelector('#t').firstChild;
    const r = document.createRange();
    r.setStart(n, da); r.setEnd(n, a);
    const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
  }, [da, a]);
}

test('Opus 5.5 col ragionamento spento: selezione e tasto destro, la spiegazione arriva senza rosso; la seconda parte già con lo sforzo basso', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await routerFinto(app);
  const page = await testServer.openReady(openTab, '<!doctype html><meta charset="utf-8"><title>Post</title>'
    + '<p id="t" style="font:18px sans-serif;margin:120px 40px">Il mitocondrio produce energia per la cellula attraverso la respirazione.</p>');
  const sezione = menuDi(page).locator('.sn-menu-inline-explain');

  await seleziona(page, 3, 14);
  await page.locator('#t').click({ button: 'right', position: { x: 60, y: 8 } });
  await expect(sezione).toContainText('Spiegazione di Opus.', { timeout: 20_000 });
  await expect(sezione).not.toHaveClass(/sn-menu-inline-error/);
  await expect(sezione).not.toContainText(/non è riuscito|modello scelto|non accetta/);
  expect(await ragionamenti(app)).toEqual([{ enabled: false }, { effort: 'low' }]);

  await page.keyboard.press('Escape');
  await seleziona(page, 15, 30);
  await page.locator('#t').click({ button: 'right', position: { x: 160, y: 8 } });
  await expect(sezione).toContainText('Spiegazione di Opus.', { timeout: 20_000 });
  expect(await ragionamenti(app)).toEqual([{ enabled: false }, { effort: 'low' }, { effort: 'low' }]);
});
