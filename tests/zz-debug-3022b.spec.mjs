import { test, expect } from './fixtures/electron.mjs';
import { home, chiedi } from './helpers/chatFinta.mjs';

test('debug riprendi', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.FILO_CHAT_TRIAGE]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const P = globalThis.SN_PROVIDERS;
    globalThis.__ris = [];
    const chat = async ({ attempts, onDelta, signal, ...resto }) => {
      globalThis.__ris.push(`chiamata t=${Date.now()} aborted=${signal && signal.aborted} signal=${!!signal} chiavi=${Object.keys(resto).join(',')} stack=${new Error().stack.split('\n').slice(2, 7).join(' | ')}`);
      if (signal) signal.addEventListener('abort', () => globalThis.__ris.push('abort'));
      await new Promise((ok, no) => {
        const t = setTimeout(ok, 4000);
        if (signal) signal.addEventListener('abort', () => { clearTimeout(t); no(Object.assign(new Error('fermato'), { name: 'AbortError' })); }, { once: true });
      });
      try { onDelta && onDelta('Troppo tardi.'); } catch (_) {}
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: 'Troppo tardi.', toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
    };
    P.streamCompleteWithFallback = chat;
    P.completeWithFallback = async (o) => (Array.isArray(o.tools) && o.tools.length ? chat(o) : { model: o.attempts[0].model, provider: o.attempts[0].provider, usage: {}, text: '', toolCalls: [], finishReason: 'stop' });
    const orig = globalThis.SN_HANDLE_FILO_CHAT;
    globalThis.SN_HANDLE_FILO_CHAT = async (...a) => { const r = await orig(...a); globalThis.__ris.push(JSON.stringify(r).slice(0, 300)); return r; };
  });
  await page.evaluate(() => {
    window.__msg = [];
    const o = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (m, cb) => {
      if (!(m && /chat/i.test(String(m.type)))) return o(m, cb);
      const t0 = Date.now();
      window.__msg.push(`→ ${m.type} reqId=${m.reqId || m.reasoningReqId}`);
      return o(m, (x) => { window.__msg.push(`← ${m.type} +${Date.now() - t0}ms ${JSON.stringify(x).slice(0, 250)}`); if (cb) cb(x); });
    };
  });
  await chiedi(page, 'una domanda lenta');
  await expect(page.locator('#stopBtn')).toBeVisible({ timeout: 5_000 });
  await page.waitForTimeout(900);
  console.log('STOP', Date.now());
  await page.locator('#stopBtn').click();
  for (let i = 0; i < 12; i += 1) {
    const s = await page.evaluate(() => {
      const b = document.querySelector('#sendBtn');
      const st = document.querySelector('#stopBtn');
      return { modo: b.dataset.modo, hidden: b.hidden, stopHidden: st.hidden, input: document.querySelector('#input').value, acts: document.querySelectorAll('.dash-activity').length };
    });
    console.log('T', i * 500, JSON.stringify(s));
    await page.waitForTimeout(500);
  }
  console.log('MSG', JSON.stringify(await page.evaluate(() => window.__msg)));
  console.log('RIS',JSON.stringify(await app.evaluate(() => globalThis.__ris)));
});
