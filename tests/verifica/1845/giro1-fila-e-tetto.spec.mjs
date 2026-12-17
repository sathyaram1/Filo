// Verifica #1845 giro 1: Gestione → Automazioni sul main vero con un Firestore finto che fa tardare scritture e letture
// di config/routines; e l'avviso del tetto dei giudici con la stima di un giudizio nel contatore.
import { test, expect } from '../../fixtures/electron.mjs';
import { apri, ROUTINES } from './server-finto.mjs';

const sulServer = (app) => app.evaluate(() => globalThis.__v1845.docs['config/routines']);
const ritardi = (app, patch, get = []) => app.evaluate((_electron, r) => {
  globalThis.__v1845.ritardiPatch = r.patch; globalThis.__v1845.ritardiGet = r.get;
}, { patch, get });
const scritte = (app, n) => expect.poll(() => app.evaluate(() => globalThis.__v1845.patch), { timeout: 10000 }).toBe(n);

test('un bilancio salvato con Invio a 5 e poi a 6, la prima scrittura lenta: resta 6 sul server e nel campo', async ({ app, openTab }) => {
  const page = await apri(app, openTab, { 'config/routines': { ...ROUTINES } });
  await expect(page.locator('#mgCap2')).toHaveValue('1');
  await ritardi(app, [800, 0]);

  await page.locator('#mgCap2').fill('5');
  await page.locator('#mgCap2').press('Enter');
  await page.locator('#mgCap2').fill('6');
  await page.locator('#mgCap2').press('Enter');

  await scritte(app, 2);
  await expect(page.locator('#mgCap2Msg')).toHaveText('Salvato.');
  expect((await sulServer(app)).cap2).toBe(6);
  await expect(page.locator('#mgCap2')).toHaveValue('6');
  await page.waitForTimeout(500);
  await expect(page.locator('#mgCap2')).toHaveValue('6');
});

test('il tetto delle verifiche salvato tre volte in fretta: vince il terzo', async ({ app, openTab }) => {
  const page = await apri(app, openTab, { 'config/routines': { ...ROUTINES } });
  await expect(page.locator('#mgTettoVerifiche')).toHaveValue('8');
  await ritardi(app, [700, 300, 0]);

  for (const v of ['3', '4', '5']) {
    await page.locator('#mgTettoVerifiche').fill(v);
    await page.locator('#mgTettoVerificheSave').click();
  }

  await scritte(app, 3);
  await expect(page.locator('#mgTettoVerificheMsg')).toHaveText('Salvato.');
  expect((await sulServer(app)).tettoVerifiche).toBe(5);
  await expect(page.locator('#mgTettoVerifiche')).toHaveValue('5');
});

test('le istruzioni per chi corregge, due salvataggi con la prima scrittura lenta: restano le seconde', async ({ app, openTab }) => {
  const page = await apri(app, openTab, { 'config/routines': { ...ROUTINES } });
  await expect(page.locator('#mgFixInstructions')).toHaveValue('di partenza');
  await ritardi(app, [800, 0]);

  await page.locator('#mgFixInstructions').fill('prima stesura');
  await page.locator('#mgFixInstructionsSave').click();
  await page.locator('#mgFixInstructions').fill('seconda stesura');
  await page.locator('#mgFixInstructionsSave').click();

  await scritte(app, 2);
  await expect(page.locator('#mgFixInstructionsMsg')).toHaveText('Salvato.');
  expect((await sulServer(app)).fixInstructions).toBe('seconda stesura');
  await expect(page.locator('#mgFixInstructions')).toHaveValue('seconda stesura');
});

test('una rilettura lenta partita prima di un salvataggio non rimette il bilancio vecchio', async ({ app, openTab }) => {
  const page = await apri(app, openTab, { 'config/routines': { ...ROUTINES } });
  await expect(page.locator('#mgCap1')).toHaveValue('0');
  // La rilettura fotografa il documento subito e risponde dopo 900 ms; la scrittura e la sua rilettura sono rapide.
  await ritardi(app, [0], [900, 0]);
  const rilettura = page.evaluate(() => window.__mgTest.loadCaps());
  await page.waitForTimeout(100);

  await page.locator('#mgCap1').fill('3');
  await page.locator('#mgCap1Save').click();
  await expect(page.locator('#mgCap1Msg')).toHaveText('Salvato.');
  await rilettura;

  expect((await sulServer(app)).cap1).toBe(3);
  await expect(page.locator('#mgCap1')).toHaveValue('3');
});

const giudici = (speso, stima, tetto = 2) => ({
  'config/routines': { ...ROUTINES },
  'config/automation': { judgeBudgetUsd: tetto },
  'identities/spesa-giudici': { spesoUsd: speso, prenotatoUsd: 0, ...(stima === null ? {} : { stimaUsd: stima }) },
});

test('tetto dei giudici: 1,80 su 2 con un giudizio stimato 0,30 dice «Tetto raggiunto»', async ({ app, openTab }) => {
  const page = await apri(app, openTab, giudici(1.8, 0.3));
  await expect(page.locator('#mgJudgeSpesaTesto')).toHaveText('Oggi: 1,80 $ su 2,00 $');
  await expect(page.locator('#mgJudgeSpesa')).toHaveClass(/is-pieno/);
  await expect(page.locator('#mgJudgeSpesaNota')).toHaveText(/^Tetto raggiunto\. /);
});

test('tetto dei giudici: 1,70 su 2 con un giudizio stimato 0,30 ci sta ancora, niente avviso', async ({ app, openTab }) => {
  const page = await apri(app, openTab, giudici(1.7, 0.3));
  await expect(page.locator('#mgJudgeSpesaTesto')).toHaveText('Oggi: 1,70 $ su 2,00 $');
  await expect(page.locator('#mgJudgeSpesa')).not.toHaveClass(/is-pieno/);
  await expect(page.locator('#mgJudgeSpesaNota')).not.toHaveText(/Tetto raggiunto/);
});
