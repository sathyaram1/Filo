import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots', '3239');
mkdirSync(SHOTS, { recursive: true });

async function rete(app, { propria }) {
  await app.evaluate(async (_e, { propria: mia }) => {
    const Module = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'))('./auth/wallet-store').save({ key: 'sk-or-v1-test-personal', pseudonym: 'prova3239' });
    const C = globalThis.SN_CONST;
    const reg = globalThis.SN_TEST_MODELS.registry;
    await globalThis.SN_STORAGE.updateSettings({ theme: 'dark', apiKeys: { openrouter: mia ? 'sk-or-v1-mia' : '' }, useDefaultModels: false, modelRegistry: reg, models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.EXPLAIN]: 'deepseek-flash' } });
    const vero = globalThis.fetch;
    globalThis.__chiamate = [];
    const j = (s, b) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });
    globalThis.fetch = async (u, i) => {
      const url = String((u && u.url) || u);
      if (!url.startsWith('https://openrouter.ai')) return vero(u, i);
      const chi = String(new Headers(i && i.headers).get('authorization') || '').slice(-8);
      globalThis.__chiamate.push(`${url.replace('https://openrouter.ai/api/v1', '')} ${chi}`);
      if (url.includes('/api/v1/key')) return j(200, { data: { limit: 11, limit_remaining: 0, limit_reset: 'weekly', usage: 11 } });
      if (url.includes('/chat/completions')) return j(403, { error: { code: 403, message: 'Key limit exceeded (weekly limit). Manage it using https://openrouter.ai/settings/keys', metadata: { error_type: 'openrouter_key_limit' } } });
      if (url.includes('/api/v1/models')) return j(200, { data: Object.values(reg).map((e, n) => ({ id: e.model, name: e.model, context_length: 128000, pricing: { prompt: String(2e-7 * (n + 1)), completion: String(2e-6 * (n + 1)) }, architecture: { input_modalities: ['text'], output_modalities: ['text'] } })) });
      return j(404, {});
    };
  }, { propria });
}

for (const propria of [false, true]) {
  test(`limite vero in chat, chiave propria ${propria}`, async ({ app, openTab }) => {
    test.setTimeout(120_000);
    const h = await home(app);
    await rete(app, { propria });
    await chiedi(h, 'ciao');
    await expect(h.locator('.dash-bubble-filo').last()).toContainText(/\w{4}/, { timeout: 20_000 });
    await h.waitForTimeout(5000);
    console.log('CHAT', JSON.stringify(await h.locator('.dash-bubble-filo').last().innerText()));
    await h.screenshot({ path: join(SHOTS, `limite-chat-${propria}.png`) });
    const p = await openTab('filo://credits/credits.html');
    await p.waitForTimeout(2000);
    console.log('PAGINA', JSON.stringify(await p.evaluate(() => document.body.innerText)));
    await p.screenshot({ path: join(SHOTS, `credits-${propria}.png`) });
    const o = await openTab('filo://options/options.html');
    await o.waitForTimeout(2500);
    console.log('OPZIONI', JSON.stringify((await o.evaluate(() => document.body.innerText)).split('\n').filter((r) => /settimana|volte quello|credit/i.test(r))));
    const r = await app.evaluate(async () => {
      const { stateText } = await globalThis.SN_FILO_STATE.assemble({ sistema: false, settimanaFresca: true });
      return [(stateText.match(/USO DELLA SETTIMANA[\s\S]{0,500}?TAB/) || ['MANCA'])[0], globalThis.__chiamate];
    });
    console.log(JSON.stringify(r, null, 1));
  });
}
