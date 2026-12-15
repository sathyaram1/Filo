// Verifica #1881 giro 2: la cancellazione per sempre dal tasto destro (strada equivalente) lascia il disco pulito?

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const PAROLA = 'Ornitorincolilla';

async function prepara(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.FILO_DASHBOARD]: 'deepseek-flash', [C.ACTIONS.FILO_CHAT_TRIAGE]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const rispondi = async ({ attempts, messages, onDelta }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      const testo = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content));
      if (messages.map(testo).join('\n').includes('Classifichi le conversazioni')) {
        return { ...base, text: JSON.stringify({ tipo: 'conversazione', titolo: 'Animali strani' }) };
      }
      const t = 'Che animale curioso, me lo segno.';
      try { onDelta && onDelta(t); } catch (_) {}
      return { ...base, text: t, toolCalls: [], finishReason: 'stop' };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = rispondi;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = rispondi;
  });
}
function fileConLaParola(cartella) {
  const aghi = [Buffer.from(PAROLA, 'utf8'), Buffer.from(PAROLA, 'utf16le')];
  const out = [];
  const giro = (d) => {
    let voci = [];
    try { voci = readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
    for (const v of voci) {
      const p = join(d, v.name);
      if (v.isDirectory()) { giro(p); continue; }
      try {
        if (statSync(p).size > 64 * 1024 * 1024) continue;
        if (aghi.some((a) => readFileSync(p).includes(a))) out.push(p.slice(cartella.length + 1));
      } catch (_) {}
    }
  };
  giro(cartella);
  return out;
}

test('tasto destro sulla bolla, «Cancella la conversazione per sempre»: il testo non resta sul disco', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  await prepara(app);
  const cartella = await app.evaluate(() => process.env.FILO_USER_DATA);
  const home = await openTab('filo://newtab/');
  await expect(home.locator('#input')).toBeVisible({ timeout: 15_000 });
  await home.locator('#input').fill(`Ho visto un ${PAROLA} al parco`);
  await home.locator('#input').press('Enter');
  await expect(home.locator('.dash-bubble-filo', { hasText: 'Che animale curioso' })).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => fileConLaParola(cartella).length).toBeGreaterThan(0);
  const bolla = home.locator('.dash-bubble-user', { hasText: PAROLA }).first();
  await bolla.scrollIntoViewIfNeeded();
  await bolla.click({ button: 'right' });
  await menuDi(home).scegli('Cancella la conversazione per sempre');
  await expect.poll(() => home.evaluate(() => window.SN_CONFIRM_UI._test.state()?.title || null)).toContain('per sempre');
  await home.evaluate(() => window.SN_CONFIRM_UI._test.click('danger') || window.SN_CONFIRM_UI._test.click('ok'));
  await expect.poll(async () => (await app.evaluate(() => globalThis.SN_FILO_CHATS.list({ nascoste: true }))).length, { timeout: 20_000 }).toBe(0);
  await expect.poll(() => fileConLaParola(cartella), { timeout: 20_000, intervals: [500, 1000, 2000] }).toEqual([]);
});
