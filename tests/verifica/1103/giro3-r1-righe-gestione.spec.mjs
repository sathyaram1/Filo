// L'incontro fra le icone di Filo (#1103) e le due azioni di Gestione arrivate da main (#2249): nel blocco di attività
// la riga dice cosa è cambiato, col disegno di Filo e senza emoji.
import { test, expect } from '../../fixtures/electron.mjs';
import { serverDiGestione, entraOwner } from '../../helpers/gestioneServer.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmText, scrollConfirmToEnd } from '../../helpers/confirm.mjs';

let s;
test.beforeAll(async () => { s = await serverDiGestione(); });
test.afterAll(async () => { await s.chiudi(); });
test.beforeEach(() => { s.azzera({ 'config/credits': { limiteSettimanaleUsd: 11, postiMassimi: 25 } }); });

const chiamata = (argomenti) => ({ toolCalls: [{ id: 'g1', name: 'impostazioni', arguments: JSON.stringify(argomenti) }] });

test('r1 la riga di un\'impostazione di Gestione letta o cambiata dice cosa è successo, col disegno di Filo', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  await modelloFinto(app, [
    chiamata({ azione: 'gestione_leggi', cerca: 'posti massimi' }),
    chiamata({ azione: 'gestione_imposta', chiave: 'limiteSettimanaleUsd', valore: 15 }),
    { text: 'Fatto tutto.' },
  ]);
  await chiedi(page, 'leggi i posti massimi e metti il limite settimanale a 15');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('15 $');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatto tutto.' })).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    for (const h of document.querySelectorAll('.dash-activity-head')) if (h.getAttribute('aria-expanded') !== 'true') h.click();
  });
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    for (const h of document.querySelectorAll('.dash-activity-seg-head')) if (h.getAttribute('aria-expanded') !== 'true') h.click();
  });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'tests/.shots/1103-giro3-gestione.png' });
  const righe = await page.locator('.dash-activity-row').evaluateAll((els) => els.map((e) => ({ testo: e.textContent.trim(), disegno: !!e.querySelector('svg') })));
  console.log('RIGHE', JSON.stringify(righe));
  expect(righe.length).toBeGreaterThanOrEqual(2);
  const tutte = righe.map((r) => r.testo).join('\n');
  expect(righe.every((r) => r.disegno)).toBe(true);
  expect(tutte).toContain('Leggo le impostazioni di Gestione');
  expect(tutte).toMatch(/Cambiato · .*Limite settimanale/);
  expect(tutte).not.toMatch(/⚙/);
});
