// Verifica #2506 giro 1, rilievo 2: in Automazioni le manopole e le stime devono seguire cosa parte davvero per classe.
import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';
import { preparaServer } from '../../helpers/configRoutinesFinta.mjs';

const PARTENZE = { visibile: { parte: 'sguardo' }, nascosto: { parte: 'verifica', cap3: 2, cap2: 1, cap1: 0 }, irreparabile: { parte: 'catena' } };

async function apri(app, openTab) {
  await preparaServer(app, { routines: { enabled: true, cap3: 3, cap2: 1, cap1: 0, classiVerifica: PARTENZE } });
  const page = await openTab('filo://manage/manage.html');
  await page.waitForFunction(() => window.__mgTest && window.filo && window.SN_CONSEGNA);
  await page.evaluate(() => window.__mgTest.whenReady());
  await apriScheda(page, 'automation');
  await expect(page.locator('#mgClassi .mg-role-stima').nth(1)).toHaveText(/\$/);
  return page;
}

// Quanti controlli si possono ancora cambiare fra quelli del selettore (visibili e non disabilitati).
const modificabili = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s)]
  .filter((el) => !el.disabled && (el.offsetParent !== null || (el.closest('.sn-select-wrap')?.offsetParent ?? null) !== null)).length, sel);
const dollari = (t) => Number((String(t).match(/circa ([\d.]+) \$/) || [])[1]);

test('r2 con lo sguardo i bilanci della classe visibile non si possono cambiare: dopo due «no» valgono quelli di «nascosto»', async ({ app, openTab }) => {
  const page = await apri(app, openTab);
  expect(await modificabili(page, '#mgClassi input[data-classe="visibile"]')).toBe(0);
});

test('r2 lo sforzo della Verifica generale non si offre: ogni verifica prende lo sforzo della sua fase', async ({ app, openTab }) => {
  const page = await apri(app, openTab);
  expect(await modificabili(page, 'select[data-ruolo="verifier"][data-campo="effort"]')).toBe(0);
});

test('r2 la stima dello sforzo per la classe nascosto conta le verifiche che partono con la scelta di adesso', async ({ app, openTab }) => {
  const page = await apri(app, openTab);
  const classe = dollari(await page.locator('#mgClassi .mg-role-stima').nth(1).textContent());
  const fase = dollari(await page.locator('.mg-role-stima[data-ruolo="verifier-nascosto"]').textContent());
  expect(classe).toBeGreaterThan(0);
  expect(fase, `fase ${fase} $ contro classe ${classe} $`).toBeLessThanOrEqual(classe * 2);
});
