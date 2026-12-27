// #2824, giro 3: la soglia Google dalla chat. Si legge, si cambia col riquadro, si annulla, e un valore storto non arriva
// al riquadro. Finti: il modello e il server (gestioneServer.mjs).

import { test, expect } from '../../fixtures/electron.mjs';
import { GESTIONE } from '../../helpers/gestione.mjs';
import { serverDiGestione, entraOwner } from '../../helpers/gestioneServer.mjs';
import { home, modelloFinto, chiamateAlModello, chiedi } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmText, scrollConfirmToEnd, CONFIRM_HOST } from '../../helpers/confirm.mjs';

let s;
test.beforeAll(async () => { s = await serverDiGestione(); });
test.afterAll(async () => { await s.chiudi(); });
test.beforeEach(() => {
  s.azzera({
    'config/automation': { enabled: false, routinesEnabled: true },
    'config/routines': { routinesEnabled: true, cap3: 3, costiTettoGiorno: 25, googleSogliaGiorno: 1.75 },
  });
});

const chiamata = (argomenti, id) => ({ toolCalls: [{ id, name: 'impostazioni', arguments: JSON.stringify(argomenti) }] });
const imposta = (chiave, valore, id = 'g1') => chiamata({ azione: 'gestione_imposta', chiave, valore }, id);
const ultima = async (app) => JSON.stringify((await chiamateAlModello(app)).at(-1));
const bolla = (page, t) => page.locator('.dash-bubble-filo', { hasText: t });

test('si legge, si porta a 2,5 €, Gestione aperta la mostra e una bozza accanto resta; annulla la rimette', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  const g = await openTab(`${GESTIONE}#automation`);
  const campo = g.locator('#mgGoogleSoglia');
  await expect(campo).toHaveValue('1,75', { timeout: 15_000 });
  await g.locator('#mgCostiTetto').fill('77');
  await shell.locator('.tab').first().click();

  await modelloFinto(app, [chiamata({ azione: 'gestione_leggi', cerca: 'soglia del conto Google' }, 'l1'), { text: 'È 1,75 €.' }]);
  await chiedi(page, 'quant\'è la soglia del conto Google?');
  await expect(bolla(page, 'È 1,75 €.')).toBeVisible({ timeout: 15_000 });
  expect(await ultima(app)).toMatch(/\[googleSogliaGiorno\] Soglia Google, €\/giorno: 1,75 €\. Ammessi: da 0,01 a 10\.000 €, o «togli»/);

  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await modelloFinto(app, [imposta('soglia Google', '2,5 €'), { text: 'Messa a 2,5 €.' }]);
  await chiedi(page, 'mettila a 2,5 euro');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('Soglia Google, €/giorno → 2,5 €');
  expect(await confirmText(page)).toContain('Adesso: 1,75 €');
  await page.screenshot({ path: 'tests/.shots/verifica-2824-chat.png' });
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect(bolla(page, 'Messa a 2,5 €.')).toBeVisible({ timeout: 15_000 });
  expect(s.patch.map((p) => p.valori)).toEqual([{ googleSogliaGiorno: 2.5 }]);
  await expect(campo).toHaveValue('2,5', { timeout: 10_000 });
  await expect(g.locator('#mgCostiTetto')).toHaveValue('77');

  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await modelloFinto(app, [{ toolCalls: [{ id: 'u1', name: 'filo', arguments: '{"azione":"annulla"}' }] }, { text: 'Ecco.' }]);
  await chiedi(page, 'annulla');
  await page.locator('.dash-action-btn', { hasText: 'Rimettere com\'era' }).click({ timeout: 15_000 });
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect(campo).toHaveValue('1,75', { timeout: 10_000 });
  expect(s.documenti['config/routines']).toMatchObject({ googleSogliaGiorno: 1.75, costiTettoGiorno: 25, cap3: 3 });
});

test('un valore fuori dai limiti, in dollari o con tre decimali non arriva al riquadro, e il modello sa cosa è ammesso', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  for (const [i, valore] of ['0', '10001', '2,555', '2,5 dollari'].entries()) {
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    await modelloFinto(app, [imposta('googleSogliaGiorno', valore, `n${i}`), { text: `Non va bene ${i}.` }]);
    await chiedi(page, `metti la soglia Google a ${valore}`);
    await expect(bolla(page, `Non va bene ${i}.`)).toBeVisible({ timeout: 15_000 });
    await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
    expect(await ultima(app)).toContain('da 0,01 a 10.000 €');
  }
  expect(s.patch).toEqual([]);
});
