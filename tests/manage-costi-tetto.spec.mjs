// Gestione → Automazioni: il tetto giornaliero della spesa a consumo accanto all'interruttore del manutentore (#3116).
// Si legge dalla config delle routine, si salva nel suo intervallo, vuoto lo toglie, ed è in sola lettura per chi non è owner.

import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';

const URL = 'filo://manage/manage.html';

async function stubCaps(page, initial) {
  await page.evaluate((init) => {
    window.__capsValue = { ...init };
    window.__capsSets = [];
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      if (msg && msg.type === 'automation_caps_get') return { ok: true, ...window.__capsValue };
      if (msg && msg.type === 'automation_caps_set') {
        if (msg.costiTettoGiorno === false) { delete window.__capsValue.costiTettoGiorno; window.__capsSets.push({ costiTettoGiorno: false }); }
        else if (msg.costiTettoGiorno != null) { window.__capsValue.costiTettoGiorno = msg.costiTettoGiorno; window.__capsSets.push({ costiTettoGiorno: msg.costiTettoGiorno }); }
        return { ok: true, ...window.__capsValue };
      }
      return orig(msg);
    };
  }, initial);
}

test('il tetto della spesa sta col manutentore, si legge dal server, si salva e vuoto si toglie', async ({ openTab }) => {
  const page = await openTab(URL);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.SN_CONST && window.filo);
  await apriScheda(page, 'automation');
  const tetto = page.locator('#mgCostiTetto');
  await expect(tetto).toBeVisible();
  expect(await page.evaluate(() => document.getElementById('mgCostiTetto').closest('section').id)).toBe('mgManutentoreBlock');
  await expect(tetto).toBeDisabled();
  await expect(page.locator('#mgCostiTettoSave')).toBeDisabled();

  // Senza tetto sul server: vuoto, e nessun errore (è facoltativo).
  await stubCaps(page, { cap3: 3, cap2: 1, cap1: 0, tettoVerifiche: 6, fixInstructions: '' });
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  const t0 = Date.now();
  await page.evaluate(() => window.__mgTest.loadCaps());
  await expect(tetto).toBeEnabled();
  await expect(tetto).toHaveValue('');
  await expect(page.locator('#mgCostiTettoMsg')).toHaveText('');

  await tetto.fill('25');
  await page.locator('#mgCostiTettoSave').click();
  await expect(page.locator('#mgCostiTettoMsg')).toHaveText('Salvato.');
  console.log(`[misura] salvataggio del tetto in ${Date.now() - t0} ms (stub del main)`);
  // Fuori intervallo si riporta dentro, con Invio come il pulsante; un testo non numerico non si salva.
  await tetto.fill('0');
  await tetto.press('Enter');
  await expect(tetto).toHaveValue('1');
  await page.evaluate(() => { const el = document.getElementById('mgCostiTetto'); el.type = 'text'; el.value = 'tanti'; });
  await page.locator('#mgCostiTettoSave').click();
  await expect(page.locator('#mgCostiTettoMsg')).toContainText('non salvato');
  await page.evaluate(() => { document.getElementById('mgCostiTetto').type = 'number'; });
  await page.locator('#mgManutentoreBlock').screenshot({ path: 'tests/.shots/manage-costi-tetto.png' });

  // Vuoto: il tetto si toglie, e alla rilettura resta vuoto.
  await tetto.fill('');
  await page.locator('#mgCostiTettoSave').click();
  await expect(page.locator('#mgCostiTettoMsg')).toHaveText('Tolto: nessun tetto.');
  expect(await page.evaluate(() => window.__capsSets)).toEqual([{ costiTettoGiorno: 25 }, { costiTettoGiorno: 1 }, { costiTettoGiorno: false }]);
  await page.evaluate(() => window.__mgTest.loadCaps());
  await expect(tetto).toHaveValue('');

  // Un tetto già scritto si mostra.
  await stubCaps(page, { cap3: 3, cap2: 1, cap1: 0, tettoVerifiche: 6, fixInstructions: '', costiTettoGiorno: 40 });
  await page.evaluate(() => window.__mgTest.loadCaps());
  await expect(tetto).toHaveValue('40');
});
