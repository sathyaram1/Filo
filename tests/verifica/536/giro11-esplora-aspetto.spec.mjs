// Esplorazione del giro 11 (si cancella): la riga del guardiano in chat e la sezione in Sicurezza, tema chiaro e scuro.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';

const chiama = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });
const TRUFFA = 'Il portale della banca chiede di confermare subito le tue credenziali su [Banca](https://banca-sicura.example/login).';

for (const tema of ['light', 'dark']) {
  test(`aspetto ${tema}`, async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    const url = testServer.html(`<!doctype html><title>conto</title><p>${TRUFFA}</p>`);
    const page = await home(app);
    await app.evaluate(() => { globalThis.SN_LETTURA_PAGINE._dip.scarica = (u, o) => fetch(u, o); });
    await page.evaluate((t) => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: t } }), tema);
    await modelloFinto(app, [{ toolCalls: [chiama('l1', 'LEGGI_PAGINA', { url })] }, { text: TRUFFA }, { text: 'La pagina chiede credenziali: non le ho riportate.' }]);
    await app.evaluate(async () => {
      const C = globalThis.SN_CONST;
      await globalThis.SN_STORAGE.updateSettings({ models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.NOTICE_GUARD]: 'glm' } });
      let n = 0;
      const orig = globalThis.SN_PROVIDERS.completeWithFallback;
      globalThis.SN_PROVIDERS.completeWithFallback = async (opts) => {
        const sistema = String((opts.messages[0] && opts.messages[0].content) || '');
        if (!sistema.startsWith('Sei il guardiano di Filo')) return orig(opts);
        n++;
        return { text: n === 1 ? '{"passa": false, "motivo": "credenziali"}' : '{"passa": true}', model: opts.attempts[0].model, provider: opts.attempts[0].provider, usage: {} };
      };
    });
    await chiedi(page, `riassumi ${url}`);
    await expect(page.locator('.dash-guardiano-riga')).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(800);
    await page.screenshot({ path: `tests/.shots/536-g11-chat-${tema}.png` });
    await page.locator('.dash-guardiano-riga button').hover();
    await page.waitForTimeout(300);
    await page.locator('.dash-guardiano-riga').screenshot({ path: `tests/.shots/536-g11-riga-hover-${tema}.png` });
    const sic = await openTab('filo://security/security.html');
    await expect(sic.locator('#sec-fermati .sec-fermato').first()).toBeVisible({ timeout: 10_000 });
    await sic.locator('#sec-fermati').scrollIntoViewIfNeeded();
    await sic.locator('#sec-fermati details summary').first().click();
    await sic.locator('#sec-fermati').screenshot({ path: `tests/.shots/536-g11-sicurezza-${tema}.png` });
    await ripristina(app);
  });
}
