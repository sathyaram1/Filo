// Verifica #2506 giro 2: in Gestione → Automazioni le stime e le manopole per classe seguono la regola del server (r3), e
// lo sguardo ha modello, sforzo e costo come le altre fasi (r4).
import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';
import { preparaServer } from '../../helpers/configRoutinesFinta.mjs';

const URL = 'filo://manage/manage.html';
const PARTENZE = { visibile: { parte: 'sguardo' }, nascosto: { parte: 'verifica', cap3: 2, cap2: 1, cap1: 0 }, irreparabile: { parte: 'catena' } };
const dollari = (t) => Number((String(t).match(/circa ([\d.]+) \$/) || [])[1]);

async function apri(openTab) {
  const page = await openTab(URL);
  await page.waitForFunction(() => window.__mgTest && window.filo && window.SN_CONSEGNA);
  await page.evaluate(() => window.__mgTest.whenReady());
  await apriScheda(page, 'automation');
  return page;
}

test('r3 la spesa della catena si legge uguale nel riquadro delle classi e nella fase della sua classe', async ({ app, openTab }) => {
  await preparaServer(app, { routines: { enabled: true, cap3: 3, cap2: 1, cap1: 0, classiVerifica: PARTENZE } });
  const page = await apri(openTab);
  const classe = await page.locator('#mgClassi .mg-role-stima').nth(2).textContent();
  const fase = await page.locator('.mg-role-stima[data-ruolo="verifier-irreparabile"]').textContent();
  await page.locator('#mgAutomation, body').first().screenshot({ path: 'tests/.shots/2506-g2-r3-stime.png' });
  expect(dollari(fase), `riquadro: «${classe}»; fase: «${fase}»`).toBe(dollari(classe));
});

test('r3 nascosto con lo sguardo: i suoi giri, che valgono dopo due «no», restano modificabili', async ({ app, openTab }) => {
  await preparaServer(app, { routines: { enabled: true, cap3: 3, cap2: 1, cap1: 0, classiVerifica: { ...PARTENZE, nascosto: { parte: 'sguardo', cap3: 2, cap2: 1, cap1: 0 } } } });
  const page = await apri(openTab);
  await expect(page.locator('#mgClassi input[data-classe="nascosto"][data-campo="cap3"]')).toBeEnabled();
});

test('r4 lo sguardo ha la sua stima di costo e una riga fra i modelli per fase', async ({ app, openTab }) => {
  await preparaServer(app, { routines: { enabled: true, cap3: 3, cap2: 1, cap1: 0, classiVerifica: PARTENZE } });
  const page = await apri(openTab);
  await expect(page.locator('#mgClassi .mg-role-stima').nth(0)).toHaveText(/circa \d+ \$ al mese/);
  await expect(page.locator('#mgRoleModelsBlock .mg-role-name', { hasText: /sguardo/i })).toHaveCount(1);
});
