// Esplorazione del giro 2 di #2884: la scheda Crediti con un account oltre la stima, resettato e misurato, fotografata.
import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';

const ORA = Date.now();
const STATO = {
  ok: true, freni: 'attivi',
  numeri: { riservaA: null, tettoB: 100, usdPer100: 2600, rinnovoA: null, rinnovoB: null, provaFino: null },
  accounts: {
    A: { pct: 42, limite: null, taratura: 2600, passo: { spesoPct: 3, quotaPct: 12.4, giornoDaMs: ORA - 3 * 3600e3 }, rinnovoAtMs: ORA + 2 * 86400e3, fermo: '', basseAperte: false, usdSettimana: 1092, usd24h: 120, accensioniSettimana: 14, accensioni24h: 3, resetAtMs: ORA - 60e3, annullabileFinoMs: ORA + 14 * 60e3 },
    B: { pct: 99, oltreStima: true, pctStimata: 120.4, prova: true, limite: 100, taratura: 2667, usdSettimana: 3211, rinnovoAtMs: ORA + 4 * 86400e3, fermo: '', basseAperte: false, misura: { usd: 2667, atMs: ORA - 6 * 86400e3 } },
  },
};

for (const tema of ['light', 'dark']) {
  test(`Crediti con reset, oltre la stima e misura (${tema})`, async ({ openTab }) => {
    const page = await openTab('filo://manage/manage.html');
    await page.waitForLoadState('domcontentloaded');
    await page.emulateMedia({ colorScheme: tema });
    await page.waitForFunction(() => window.__mgTest && window.filo);
    await page.evaluate((s) => {
      const orig = window.filo.message.bind(window.filo);
      window.filo.message = async (msg) => {
        if (msg && msg.type === 'auth_status') return { ok: true, isAdmin: true, signedIn: true };
        if (msg && msg.type === 'routine_crediti_get') return JSON.parse(JSON.stringify(s));
        return orig(msg);
      };
    }, STATO);
    await page.evaluate(() => window.__mgTest.setAdmin(true));
    await apriScheda(page, 'crediti');
    await expect(page.locator('#panel-crediti')).toHaveClass(/mg-panel--active/);
    await page.waitForTimeout(800);
    await page.screenshot({ path: `tests/.shots/verifica-2884-giro2-crediti-${tema}.png`, fullPage: true });
  });
}
