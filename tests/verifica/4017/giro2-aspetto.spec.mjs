// Giro 2 di #4017, esplorazione: il riquadro della fila in Automazioni, chiaro e scuro, con la casella dei lavori insieme.
import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '.shots');
mkdirSync(SHOTS, { recursive: true });

test('aspetto del riquadro della fila', async ({ openTab }) => {
  const page = await openTab('filo://manage/manage.html');
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady && window.filo && window.SN_MANAGE_FILA);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(() => {
    window.__inviati = [];
    const orig = window.filo.message.bind(window.filo);
    let sess = { filaAccesa: true, filaTetto: 200, filaSogliaIncagliatoOre: 12, filaEsclusi: ['src/shared/patchNotes.js'] };
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (t === 'fila_quanto_get') return { ok: true, accesa: true, voci: {} };
      if (t === 'merge_approvals_get') return { ok: true, pending: [], failed: [], recent: [], preapproved: [], ttlMs: 1 };
      if (t === 'automation_sessions_get') return Object.assign({ ok: true, letto: true }, sess);
      if (t === 'automation_sessions_set') {
        const { type, ...resto } = msg;
        window.__inviati.push(resto);
        sess = Object.assign({}, sess, resto);
        return Object.assign({ ok: true, letto: true }, sess);
      }
      return orig(msg);
    };
    window.__mgTest.setAdmin(true);
  });
  await apriScheda(page, 'automation');
  const blocco = page.locator('#mgFilaBlock');
  await expect(page.locator('#mgFilaTetto')).toHaveValue('200');
  for (const tema of ['light', 'dark']) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; document.documentElement.setAttribute('data-sn-theme', t); }, tema);
    await blocco.screenshot({ path: join(SHOTS, `4017-fila-${tema}.png`) });
  }
  const c = page.locator('#mgGruppoCancello');
  if (!(await c.count())) return;
  const esiti = [];
  for (const v of ['', '0', '11', '2.5', '-3', '1e1', '10', '1']) {
    await c.fill(v);
    await c.press('Tab');
    await expect(page.locator('#mgGruppoCancelloMsg')).not.toHaveText('');
    await expect(page.locator('#mgGruppoCancelloMsg')).toHaveText(/alvato/);
    esiti.push([v, await page.locator('#mgGruppoCancelloMsg').textContent(), await c.inputValue(), await page.evaluate(() => window.__inviati.length)]);
    if (v === '11') await blocco.screenshot({ path: join(SHOTS, '4017-fila-errore.png') });
  }
  console.log('ESITI ' + JSON.stringify(esiti));
});
