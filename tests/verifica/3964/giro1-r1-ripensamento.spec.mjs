// #3964 giro 1: chi ci ripensa dopo un no riceve il riquadro al primo passo del modello e, dopo il sì, una risposta sola.

import { test, expect } from '../../fixtures/electron.mjs';
import { serverDiGestione, entraOwner } from '../../helpers/gestioneServer.mjs';
import { home, modelloFinto, chiamateAlModello, chiedi } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmText, scrollConfirmToEnd, CONFIRM_HOST } from '../../helpers/confirm.mjs';

const DOCS = { 'config/credits': { limiteSettimanaleUsd: 11, sogliaLeggeraPct: 90, postiMassimi: 25, invitesMaxUses: 3, moltiplicatore: 3 } };
const FATTO = 'Ho portato il limite settimanale a 15 $.';
let s;
test.beforeAll(async () => { s = await serverDiGestione(); });
test.afterAll(async () => { await s.chiudi(); });
test.beforeEach(() => { s.azzera(DOCS); });

const imposta = (id) => ({ toolCalls: [{ id, name: 'impostazioni', arguments: JSON.stringify({ azione: 'gestione_imposta', chiave: 'limiteSettimanaleUsd', valore: 15 }) }] });

async function ripensaci(app, page, frase) {
  await entraOwner(app, s.base);
  await modelloFinto(app, [imposta('g1'), { text: 'Va bene, resta com\'è.' }]);
  await chiedi(page, 'alza il tetto elargibile a 15 dollari');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('15 $');
  await clickConfirm(page, 'cancel');
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
  await expect(page.locator('.dash-bubble-filo', { hasText: 'resta com' })).toBeVisible({ timeout: 15_000 });
  expect(s.patch, 'un no non scrive').toEqual([]);

  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await modelloFinto(app, [imposta('g2'), { text: FATTO }]);
  await chiedi(page, frase);
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('15 $');
  expect(s.patch, 'prima del sì non è scritto niente').toEqual([]);
  // Il giro in più, se c'è, scrive la risposta mentre il riquadro è aperto.
  await page.waitForTimeout(1500);
  const primaDelSi = (await chiamateAlModello(app)).length;
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect.poll(() => s.patch.length, { timeout: 10_000 }).toBe(1);
  expect(s.patch[0].valori).toEqual({ limiteSettimanaleUsd: 15 });
  const risposte = page.locator('.dash-bubble-filo', { hasText: FATTO });
  await expect(risposte.first()).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1500);
  expect(await risposte.count(), 'la risposta compare una volta sola').toBe(1);
  expect(primaDelSi, 'una chiamata sola prima del sì').toBe(1);
  expect(JSON.stringify((await chiamateAlModello(app)).at(-1))).toMatch(/Limite settimanale, da 11 \$ a 15 \$/);
}

for (const frase of ['anzi sì, mettilo a 15', 'ho cambiato idea, mettilo a 15', 'Scusa, ho sbagliato: mettilo a 15']) {
  test(`«${frase}»: una risposta sola`, async ({ app }) => {
    test.setTimeout(90_000);
    await ripensaci(app, await home(app), frase);
  });
}

for (const frase of ['in effetti sì, mettilo a 15', 'hai ragione tu, mettilo a 15', 'certo che sì, mettilo a 15']) {
  test(`r1 «${frase}»: una risposta sola`, async ({ app }) => {
    test.setTimeout(90_000);
    await ripensaci(app, await home(app), frase);
  });
}

test('r2 «metti il tema scuro. Ho sbagliato?»: la domanda ha la sua risposta', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await modelloFinto(app, [
    { toolCalls: [{ id: 't1', name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'tema', valore: 'scuro' }) }] },
    { text: 'No, di sera si legge meglio.' },
  ]);
  await chiedi(page, 'metti il tema scuro. Ho sbagliato?');
  await expect.poll(async () => (await app.evaluate(() => globalThis.SN_STORAGE.getSettings())).theme, { timeout: 15_000 }).toBe('dark');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'si legge meglio' })).toBeVisible({ timeout: 8_000 });
});
