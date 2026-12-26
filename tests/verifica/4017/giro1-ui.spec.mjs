// Verifica #4017, giro 1: esplorazione della riga «Lavori server provati insieme» in Automazioni.
import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '.shots');
mkdirSync(SHOTS, { recursive: true });

test('scheda Automazioni, la fila', async ({ openTab }) => {
  const page = await openTab('filo://manage/manage.html');
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady && window.filo && window.SN_MANAGE_FILA);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(() => {
    window.__v = [];
    const sess = { filaAccesa: true, filaTetto: 200, filaSogliaIncagliatoOre: 12, filaEsclusi: ['src/shared/patchNotes.js'], gruppoCancello: 5 };
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (m) => {
      if (m.type === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (m.type === 'fila_quanto_get') return { ok: true, accesa: true, voci: {}, fila: { tetto: 200, inFila: 4, emergenze: 1, giorni: 1.5, lavori: {}, incagliati: [] } };
      if (m.type === 'automation_sessions_get') return { ok: true, letto: true, ...sess };
      if (m.type === 'automation_sessions_set') { window.__v.push(m); if (m.gruppoCancello !== undefined) sess.gruppoCancello = m.gruppoCancello; return { ok: true, letto: true, ...sess }; }
      return orig(m);
    };
    window.__mgTest.setAdmin(true);
  });
  await apriScheda(page, 'automation');
  const blocco = page.locator('#mgFilaBlock');
  await expect(blocco).toBeVisible();
  for (const tema of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: tema });
    await page.waitForTimeout(400);
    await blocco.scrollIntoViewIfNeeded();
    await blocco.screenshot({ path: join(SHOTS, `v4017-fila-${tema}.png`) });
  }
  const campo = page.locator('#mgGruppoCancello');
  if (!(await campo.count())) return;
  for (const v of ['', '0', '11', '2.5', '-3', '1e1', '007', '10', '1']) {
    const prima = await page.evaluate(() => window.__v.length);
    await campo.fill(v);
    await campo.press('Tab');
    await page.waitForTimeout(250);
    const [msg, val, inviati] = [await page.locator('#mgGruppoCancelloMsg').textContent(), await campo.inputValue(), await page.evaluate((n) => window.__v.slice(n).map((m) => JSON.stringify(m)), prima)];
    console.log(`RIGA «${v}» → msg «${msg}» campo «${val}» inviati ${inviati.join()}`);
  }
  await campo.fill('11');
  await campo.press('Tab');
  await page.waitForTimeout(200);
  await blocco.screenshot({ path: join(SHOTS, 'v4017-fila-errore.png') });
  await page.locator('[data-fila-riga="gruppoCancello"] label').click({ button: 'right' });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOTS, 'v4017-fila-menu.png') });
});
