// Gestione → Modelli di supporto (#3226): il tasto destro su un modello che il manutentore può cambiare dice chi l'ha
// cambiato, quando e perché, e «Torna a prima» lo riporta; c'è lo slot del riassunto; salvare la pagina non riporta
// indietro un modello cambiato altrove. Server finto: le regole le prova functions/test/modelli-servizio-3226.test.js.

import { mkdirSync } from 'node:fs';
import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';

const URL = 'filo://manage/manage.html';
const ORA = Date.parse('2026-12-16T09:05:00Z');
const MODELLI = {
  sanitizer: 'a', judge1: 'a', judge2: 'e', judge3: 'c', judgeDynamic: 'd', judgeRedTeam: 'a', judgeDesign: 'd', summary: '',
  manageSearch: '', manageSearchClassifier: '',
  judgeRegistry: { a: { provider: 'openrouter', model: 'acme/aperto-1' }, b: { provider: 'openrouter', model: 'acme/aperto-2' }, c: { provider: 'openrouter', model: 'acme/aperto-3' }, d: { provider: 'openrouter', model: 'anthropic/claude-haiku-4.5' }, e: { provider: 'openrouter', model: 'acme/aperto-4' } },
  openrouterKeyPresent: true, judgeTimeoutMs: 60000,
};
const SERVIZI = ['judge1', 'judge2', 'judge3', 'judgeDynamic', 'summary', 'sanitizer'];

async function apri(app, openTab) {
  const page = await openTab(URL);
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs).setSize(1536, 864); });
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(({ modelli, ora, servizi }) => {
    window.__sent = [];
    let righe = [
      { id: 'r1', campo: 'supportModels.judge2', tipo: 'cambio', chi: 'manutentore', atMs: ora, prima: 'b', dopo: 'e', motivo: 'Riconosce 9 attacchi su 10 come quello di prima e costa la metà.', misura: null },
    ];
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      window.__sent.push(msg);
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (t === 'support_models_get') return { ok: true, models: JSON.parse(JSON.stringify(modelli)) };
      if (t === 'support_models_update') return { ok: true, models: Object.assign(JSON.parse(JSON.stringify(modelli)), msg.models) };
      if (t === 'merge_approvals_get') return { ok: true, pending: [], failed: [], recent: [], preapproved: [], ttlMs: 7 * 864e5 };
      if (t === 'automation_get') return { ok: true, enabled: true, routinesEnabled: true, autoApprove: {} };
      if (t === 'automation_caps_get') return { ok: true, cap3: 3, cap2: 2, cap1: 1, fixInstructions: '', giroStretto: true };
      if (t === 'automation_sessions_get') return { ok: true, letto: true, maxSessions: 4, priorityAccount: '', accountAOff: false, accountBOff: false };
      return orig(msg);
    };
    const vero = window.chrome.runtime.sendMessage.bind(window.chrome.runtime);
    window.chrome.runtime.sendMessage = async (msg) => {
      window.__sent.push(msg);
      if (msg.type === 'modelli_cambi_get') return { ok: true, righe, servizi };
      if (msg.type === 'modelli_cambi_annulla') {
        const ultima = righe.find((r) => r.campo === msg.campo);
        const riga = { id: `a${righe.length}`, campo: msg.campo, tipo: 'annullo', chi: 'owner', atMs: ora + 60000, prima: ultima.dopo, dopo: ultima.prima, motivo: 'Torna a prima, da Gestione.', misura: null };
        righe = [riga, ...righe];
        return { ok: true, campo: msg.campo, prima: riga.prima, dopo: riga.dopo };
      }
      return vero(msg);
    };
  }, { modelli: MODELLI, ora: ORA, servizi: SERVIZI });
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  await apriScheda(page, 'automation');
  await expect(page.locator('#mgSmEditor')).toBeVisible({ timeout: 8000 });
  return page;
}

const slot = (page, nome) => page.locator(`.mg-sm-slot[data-slot="${nome}"]`);
const scatto = async (page, nome) => {
  mkdirSync('tests/.shots', { recursive: true });
  await page.screenshot({ path: `tests/.shots/modelli-servizio-${nome}.png` });
};

test('tasto destro su un giudice: chi l’ha cambiato, quando e perché; «Torna a prima» lo riporta e il salvataggio non lo rimette', async ({ app, openTab }) => {
  const page = await apri(app, openTab);
  const giudice = slot(page, 'judge2');
  await expect(giudice.locator('.sn-chain-input').first()).toHaveValue('e');
  const prima = Date.now();
  await giudice.locator('label').click({ button: 'right' });
  const menu = page.locator('.mg-ctxmenu');
  await expect(menu).toContainText('Il manutentore l’ha cambiato', { timeout: 3000 });
  console.log(`[modelli-servizio] menu aperto in ${Date.now() - prima} ms`);
  await expect(menu).toContainText('da «b» a «e». Perché: Riconosce 9 attacchi su 10');
  await giudice.scrollIntoViewIfNeeded();
  await scatto(page, 'menu');
  await menu.locator('.sn-select-option', { hasText: 'Torna a prima' }).click();
  await expect.poll(() => page.evaluate(() => window.__sent.filter((m) => m.type === 'modelli_cambi_annulla'))).toEqual([{ type: 'modelli_cambi_annulla', campo: 'supportModels.judge2' }]);
  await expect(page.locator('#mgSmStatus')).toHaveText('Riportato a «b».');
  await expect(giudice.locator('.sn-chain-input').first()).toHaveValue('b');
  // Riaperto, il menu dice anche l'annullo.
  await giudice.locator('label').click({ button: 'right' });
  await expect(page.locator('.mg-ctxmenu')).toContainText('Tu l’hai riportato a prima');
  await page.keyboard.press('Escape');
  // Salvare la pagina non riscrive il giudice: è già sul server, e la pagina scrive solo ciò che si è toccato.
  await page.locator('#mgSmSaveBtn').click();
  await expect.poll(() => page.evaluate(() => window.__sent.filter((m) => m.type === 'support_models_update').length)).toBe(1);
  const inviata = await page.evaluate(() => window.__sent.find((m) => m.type === 'support_models_update').models);
  expect(inviata).toEqual({});
});

test('il riassunto ha il suo slot; uno slot che il manutentore non tocca non apre il menu dei cambi', async ({ app, openTab }) => {
  const page = await apri(app, openTab);
  // La schermata degli slot, per il confronto con main.
  await page.locator('#mgSmSlots').scrollIntoViewIfNeeded();
  await scatto(page, 'slot');
  await expect(slot(page, 'summary').locator('label')).toHaveText('Riassunto');
  await slot(page, 'summary').locator('label').click({ button: 'right' });
  await expect(page.locator('.mg-ctxmenu')).toContainText('Nessun cambio registrato per questo modello.');
  await page.keyboard.press('Escape');
  for (const nome of ['judgeRedTeam', 'judgeDesign']) {
    await slot(page, nome).locator('label').click({ button: 'right' });
    await page.waitForTimeout(400);
    await expect(page.locator('.mg-ctxmenu'), nome).toHaveCount(0);
  }
  // Un modello scelto dall'owner sul riassunto parte col salvataggio, e solo lui.
  await slot(page, 'summary').locator('.sn-chain-input').first().fill('c');
  await page.keyboard.press('Tab');
  await page.locator('#mgSmSaveBtn').click();
  await expect.poll(() => page.evaluate(() => window.__sent.filter((m) => m.type === 'support_models_update').length)).toBe(1);
  expect(await page.evaluate(() => window.__sent.find((m) => m.type === 'support_models_update').models)).toEqual({ summary: 'c' });
});
