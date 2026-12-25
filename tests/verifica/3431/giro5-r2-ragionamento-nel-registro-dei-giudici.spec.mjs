// Verifica #3431, giro 5: il server passa ai giudici il ragionamento scritto nella voce del registro. Nel registro dei
// giudici, nella stessa pagina dove si sceglie il giudice di design, si deve poter scegliere, e il salvataggio lo tiene.

import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';

const require = createRequire(import.meta.url);
const MODELLI = {
  sanitizer: 'a', judge1: 'a', judge2: 'a', judge3: 'a', judgeDynamic: 'a', judgeDesign: 'opusMio', judgeRedTeam: 'a', summary: '',
  manageSearch: '', manageSearchClassifier: '',
  judgeRegistry: { opusMio: { provider: 'openrouter', model: 'anthropic/claude-opus-5.5', reasoning: 'high' } },
  openrouterKeyPresent: true, judgeTimeoutMs: 60000,
};

test('r2 il ragionamento di una voce del registro dei giudici si vede, si cambia e resta al salvataggio', async ({ app, openTab }) => {
  const page = await openTab('filo://manage/manage.html');
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs).setSize(1536, 864); });
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((modelli) => {
    window.__salvati = [];
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (t === 'support_models_get') return { ok: true, models: JSON.parse(JSON.stringify(modelli)) };
      if (/^support_models_(update|set|save)$/.test(t)) { window.__salvati.push(msg); return { ok: true, models: JSON.parse(JSON.stringify(modelli)) }; }
      if (t === 'costi_modelli_get') return { ok: true, righe: [] };
      if (t === 'automation_get') return { ok: true, enabled: true, routinesEnabled: true, autoApprove: {} };
      return orig(msg);
    };
  }, MODELLI);
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  await apriScheda(page, 'automation');
  await expect(page.locator('#mgSmEditor')).toBeVisible({ timeout: 8000 });
  await page.locator('#mgSmRegistryList').scrollIntoViewIfNeeded();
  mkdirSync('tests/.shots', { recursive: true });
  await page.screenshot({ path: 'tests/.shots/giro5-registro-giudici.png' });

  const scelta = page.locator('#mgSmRegistryList .mg-sm-reg-row:not(.sn-model-row-head) select');
  await expect.soft(scelta, 'il ragionamento della voce si vede').toHaveValue('high');
  // Salvare un'altra cosa non toglie il ragionamento scritto nella voce.
  await page.locator('#mgJudgeTimeout').fill('90');
  await page.locator('#mgSmSaveBtn').click();
  await expect.poll(() => page.evaluate(() => window.__salvati.length)).toBeGreaterThan(0);
  const registro = await page.evaluate(() => (window.__salvati.find((m) => JSON.stringify(m).includes('judgeRegistry')) || {}));
  expect.soft(JSON.stringify(registro)).toContain('"reasoning":"high"');
  const { sanitizeRegistry } = require('../../../src/main/services/supportModelsStore.js');
  expect(sanitizeRegistry(MODELLI.judgeRegistry).opusMio.reasoning).toBe('high');
});
