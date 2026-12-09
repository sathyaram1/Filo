// Verifica #2395, giro 1: la conferma di «Dimentica…» nomina il dispositivo come lo mostra la riga.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, ripristina } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null);
    globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(null);
    globalThis.SN_DISPOSITIVI_VICINI._perProve.ripristina();
  }).catch(() => {});
  await ripristina(app).catch(() => {});
});

test('r4 due i17: la conferma di Dimentica sulla seconda dice «Cuffiette B», non un «i17» che vale per tutte e due', async ({ app }) => {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.BT_DISPOSITIVO]: 'gemma' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const u = String((messages.find((m) => m.role === 'user') || {}).content || '');
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {} };
      if (!/Nome vero: i17/.test(u)) return { ...base, text: '' };
      return { ...base, text: '{"icona":"inEar","nome":"Cuffiette","nomeNuovo":"Cuffiette nuove"}' };
    };
    const disp = [
      { indirizzo: '00:11:22:33:44:03', nome: 'i17', collegato: false },
      { indirizzo: '00:11:22:33:44:04', nome: 'i17', collegato: false },
    ];
    globalThis.__dimenticati = [];
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async radio(p) { return { ok: true, acceso: p.acceso }; },
      async btElenco() { return { ok: true, acceso: true, dispositivi: disp.map((d) => ({ ...d })) }; },
      async btCollega(p) { return { ok: true, collegato: p.collega }; },
      async btDimentica(p) { globalThis.__dimenticati.push(p.indirizzo); return { ok: true }; },
      async wifiElenco() { return { ok: true, acceso: true, reti: [], attuale: null }; },
    });
    globalThis.__pc = { batteria: { livello: 70 }, rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 25, muto: false }, wifi: { acceso: true } };
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
  });
  const page = await home(app);
  const voce = page.locator('#altro .dash-sis-voce[data-voce="bluetooth"]');
  await expect(voce).toBeVisible({ timeout: 10_000 });
  await voce.click();
  const box = page.locator('.dash-sis-box');
  const seconda = box.locator('.dash-sis-disp', { hasText: 'Cuffiette B' });
  await expect(seconda).toBeVisible({ timeout: 10_000 });
  await seconda.click({ button: 'right' });
  await menuDi(page).voce('Dimentica…').first().click();
  const conferma = page.getByRole('button', { name: 'Dimentica', exact: true });
  await expect(conferma).toBeVisible({ timeout: 5_000 });
  const dialogo = page.locator('[role="dialog"], [role="alertdialog"]').filter({ has: conferma });
  await expect(dialogo).toContainText('Cuffiette B');
});
