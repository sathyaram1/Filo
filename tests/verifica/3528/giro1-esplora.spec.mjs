import fs from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';

test('40 si salva dalle due strade, 41 no, freccia ferma al massimo', async ({ openTab, electronApp }) => {
  const page = await openTab('filo://manage/manage.html');
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.SN_CONST && window.filo && window.SN_ROUTINE_SESSIONI);
  await apriScheda(page, 'automation');
  await page.evaluate(() => {
    const RS = window.SN_ROUTINE_SESSIONI;
    window.__doc = {};
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      if (msg?.type === 'automation_sessions_get') return { ok: true, ...RS.leggiDoc(window.__doc) };
      if (msg?.type === 'automation_sessions_set') {
        const e = RS.valida(msg);
        if (!e.ok) return { ok: false, error: e.testo };
        Object.assign(window.__doc, e.valori);
        return { ok: true, ...RS.leggiDoc(window.__doc) };
      }
      return orig(msg);
    };
  });
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  await page.evaluate(() => window.__mgTest.loadSessions());
  fs.mkdirSync('tests/.shots', { recursive: true });
  for (const [campo, tasto, msg, chiave] of [
    ['#mgMaxSessions', '#mgMaxSessionsSave', '#mgMaxSessionsMsg', 'maxSessions'],
    ['#mgRiservatiTetto', '#mgRiservatiTettoSave', '#mgRiservatiTettoMsg', 'riservatiTetto'],
  ]) {
    const c = page.locator(campo);
    await expect(c).toHaveValue('20');
    await c.fill('40');
    await page.locator(tasto).click();
    await expect(page.locator(msg)).toHaveText('Salvato.');
    expect(await page.evaluate((k) => window.__doc[k], chiave)).toBe(40);
    await c.press('ArrowUp');
    await expect(c).toHaveValue('40');
    await c.fill('41');
    await c.press('Enter');
    await expect(page.locator(msg)).toContainText('da 1 a 40. Non salvato.');
    expect(await page.evaluate((k) => window.__doc[k], chiave)).toBe(40);
    await page.locator(campo).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `tests/.shots/3528-${chiave}.png` });
  }
});
