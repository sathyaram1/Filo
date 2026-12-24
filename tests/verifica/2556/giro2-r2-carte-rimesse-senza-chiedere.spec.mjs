// #2556 punto 6: una voce del tasto destro che butta quello che l'utente ha fatto chiede prima, o lascia un modo di
// tornare. «Rimetti le carte com'erano» butta la disposizione della home fatta a mano.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const TORNA = /annulla|rimetti/i;

test('r2 «Rimetti le carte com\'erano» non butta la disposizione senza chiedere né dare modo di tornare', async ({ app, shell, openTab }) => {
  const page = await openTab('filo://newtab/');
  const griglia = page.locator('.dash-altro-griglia.vista');
  await expect(griglia).toBeVisible();
  const vista = () => app.evaluate(async () => {
    const k = globalThis.SN_CONST.STORAGE_KEYS.FILO_CARTE_HOME;
    return JSON.stringify(globalThis.SN_CARTE_HOME.normalizza((await globalThis.chrome.storage.local.get(k))[k]));
  });
  const serie = await vista();
  for (const mossa of [{ tipo: 'sposta', carta: 'cronologia', cella: 0 }, { tipo: 'nascondi', chiave: 'timer' }]) {
    await page.evaluate((m) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.CARTE_HOME_MODIFICA, mossa: m }), mossa);
  }
  const mia = await vista();
  expect(mia, 'la disposizione è stata cambiata').not.toBe(serie);
  await page.locator('#altroPiu').click({ button: 'right' });
  await menuDi(page).scegli('Rimetti le carte com’erano');
  await page.waitForTimeout(1200);
  const persa = (await vista()) !== mia;
  let ritorno = false;
  for (const p of [page, shell]) {
    for (const b of await p.locator('button, [role="button"], a').filter({ hasText: TORNA }).all()) if (await b.isVisible().catch(() => false)) ritorno = true;
  }
  expect(!persa || ritorno, 'la disposizione fatta a mano è persa, e niente a schermo la rimette').toBe(true);
});
