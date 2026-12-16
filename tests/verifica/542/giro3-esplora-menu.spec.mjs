// Esplorazione del giro 3 (#542): il tasto destro su chi ha servito, col menu a icone arrivato da main (#2555).
import { test, expect } from '../../fixtures/electron.mjs';
import { GESTIONE, ricaricaSu } from '../../helpers/gestione.mjs';
import { menuDi, stratoConMenu } from '../../helpers/menuContestuale.mjs';

const SERVITO = {
  limite: 1000, letti: 10, dal: '2026-11-18T08:00:00.000Z', al: '2026-11-20T10:00:00.000Z',
  conti: [
    { host: 'DeepInfra', modello: 'qwen/qwen3', n: 5 },
    { host: 'Novita', modello: 'qwen/qwen3', n: 3 },
    { host: '', modello: 'qwen/qwen3', n: 2 },
  ],
};

async function apri(openTab) {
  const page = await openTab(GESTIONE);
  await page.addInitScript((servito) => {
    const cfg = { apiKeysPresent: { openrouter: true }, modelRegistry: {}, models: {}, excludedProviders: ['Google'] };
    window.__sent = [];
    const stub = async (msg) => {
      window.__sent.push(msg);
      if (msg.type === 'defaults_get') return { ok: true, config: cfg };
      if (msg.type === 'wallet_owner_served_by') return { ok: true, servito };
      if (msg.type === 'defaults_update') return { ok: true, config: { ...cfg, ...(msg.config || {}) } };
      if (orig && !/^(defaults|default_|audio_|test_default|wallet_)/.test(String(msg.type))) return orig(msg);
      return { ok: true };
    };
    const orig = window.chrome?.runtime?.sendMessage?.bind(window.chrome.runtime);
    if (window.chrome && window.chrome.runtime) window.chrome.runtime.sendMessage = stub;
    else window.chrome = { runtime: { sendMessage: stub } };
  }, SERVITO);
  await ricaricaSu(page, 'predefiniti');
  await expect(page.locator('#editor')).toBeVisible({ timeout: 8_000 });
  return page;
}

test('tasto destro su un fornitore: Escludi lo mette fra gli esclusi, Rileggi rilegge', async ({ openTab }) => {
  const page = await apri(openTab);
  const righe = page.locator('#servitoList li');
  await expect(righe.nth(0)).toHaveText(/^DeepInfra\s*50% \(5\)$/);
  await page.evaluate(() => {
    window.__ctx = [];
    document.addEventListener('contextmenu', (e) => window.__ctx.push([e.target.tagName, e.defaultPrevented]), true);
    const orig = window.SN_MANAGE_MENU.apri;
    window.SN_MANAGE_MENU.apri = (...a) => { window.__ctx.push(['apri', a[2].map((v) => v.testo)]); return orig(...a); };
    const I = window.SN_MENU_ICONS; const ov = I.apriVoci;
    I.apriVoci = (o) => { const r = ov(o); window.__ctx.push(['apriVoci', r]); return r; };
  });
  await righe.nth(0).click({ button: 'right' });
  await page.waitForTimeout(500);
  console.log('CTX', JSON.stringify(await page.evaluate(() => window.__ctx)));
  const menu = menuDi(await stratoConMenu(page).catch(() => page));
  await page.waitForTimeout(1500);
  console.log('DIAG', JSON.stringify(await page.evaluate(() => ({
    icons: !!window.SN_MENU_ICONS, apriVoci: !!window.SN_MENU_ICONS?.apriVoci, mm: !!window.SN_MANAGE_MENU,
    ctx: document.querySelectorAll('.mg-ctxmenu').length, snmenu: document.querySelectorAll('.sn-menu').length,
  }))));
  console.log('STRATO', await menu.locator('.sn-menu').count().catch((e) => String(e)));
  await expect(menu.principale).toBeVisible();
  console.log('NOMI', JSON.stringify(await menu.nomi()));
  await menu.scegli('Escludi DeepInfra');
  await expect(page.locator('#excludedList .sn-excluded-name').last()).toHaveValue('DeepInfra');
  await expect(page.locator('#excludedList .sn-excluded-note').last()).toBeFocused();
  await expect(righe.nth(0)).toHaveText(/^DeepInfra · fornitore escluso/);
  await righe.nth(0).click({ button: 'right' });
  expect(await menu.haVoce('Escludi DeepInfra')).toBe(false);
  const lette = () => page.evaluate(() => window.__sent.filter((m) => m.type === 'wallet_owner_served_by').length);
  const prima = await lette();
  await menu.scegli('Rileggi dal server');
  await expect.poll(lette).toBe(prima + 1);
  await page.locator('#servitoStato').click({ button: 'right' });
  await menu.scegli('Rileggi dal server');
  await expect.poll(lette).toBe(prima + 2);
});
