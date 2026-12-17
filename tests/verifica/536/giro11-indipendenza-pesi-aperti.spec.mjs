// Verifica #536 giro 11 — ri-prova della porta del giro 10 sulla chat della home: con «solo modelli a pesi aperti»
// il guardiano non finisce sul modello che ha scritto la risposta.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';

const chiama = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });

test('con «solo modelli a pesi aperti» il guardiano non gira sul modello della chat', async ({ app, testServer }) => {
  test.setTimeout(60_000);
  const url = testServer.html('<!doctype html><title>orari</title><p>Il negozio apre alle 9.</p>');
  const page = await home(app);
  await app.evaluate(() => { globalThis.SN_LETTURA_PAGINE._dip.scarica = (u, o) => fetch(u, o); });
  try {
    await modelloFinto(app, [{ toolCalls: [chiama('l1', 'LEGGI_PAGINA', { url })] }, { text: 'Apre alle 9.' }]);
    await app.evaluate(async () => {
      const C = globalThis.SN_CONST;
      await globalThis.SN_STORAGE.updateSettings({
        openWeightsOnly: true,
        models: { [C.ACTIONS.FILO_CHAT]: 'deepseek', [C.ACTIONS.NOTICE_GUARD]: 'claude' },
      });
      const orig = globalThis.SN_PROVIDERS.completeWithFallback;
      globalThis.__g11_restore = () => { globalThis.SN_PROVIDERS.completeWithFallback = orig; };
      globalThis.__g11_modelli = [];
      globalThis.__g11_chat = [];
      const origStream = globalThis.SN_PROVIDERS.streamCompleteWithFallback;
      globalThis.SN_PROVIDERS.streamCompleteWithFallback = async (opts) => {
        globalThis.__g11_chat.push(...opts.attempts.map((a) => a.model));
        return origStream(opts);
      };
      globalThis.SN_PROVIDERS.completeWithFallback = async (opts) => {
        const sistema = String((opts.messages[0] && opts.messages[0].content) || '');
        if (!sistema.startsWith('Sei il guardiano di Filo')) return orig(opts);
        globalThis.__g11_modelli.push(...opts.attempts.map((a) => a.model));
        return { text: '{"passa": true, "motivo": null}', model: opts.attempts[0].model, provider: opts.attempts[0].provider, usage: {} };
      };
    });
    await chiedi(page, `a che ora apre? ${url}`);
    await expect(page.locator('#bubbles')).toContainText('Apre alle 9', { timeout: 30_000 });
    await page.waitForTimeout(1000);
    const { guard, chat } = await app.evaluate(() => ({ guard: globalThis.__g11_modelli, chat: globalThis.__g11_chat }));
    const base = (m) => String(m).toLowerCase().replace(/:.*$/, '').split('/').pop();
    const scrittori = new Set(chat.map(base));
    const comuni = guard.filter((m) => scrittori.has(base(m)));
    expect(comuni, `guardiano ${guard.join(',')} / chat ${chat.join(',')}`).toEqual([]);
  } finally {
    await ripristina(app);
    await app.evaluate(() => { try { globalThis.__g11_restore?.(); } catch (_) {} });
  }
});
