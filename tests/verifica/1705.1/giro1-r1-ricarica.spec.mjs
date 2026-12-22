// #1705.1, giro 1: una richiesta tornata nel campo dopo una ricarica della home non cede il posto a un altro suggerimento.
import { test, expect } from '../../fixtures/electron.mjs';
import { homeConSuggerimenti, ripristinaModelli } from '../../helpers/suggerimentiHome.mjs';
import { copione, lascia } from '../../helpers/copione.mjs';

const RACCOLTA = 'apri https://esempio.test/raccolta';
const RIASSUMI = 'riassumimi le notizie di oggi';
const VOCI = [
  { text: 'Riprendi i tuoi appunti', action: { type: 'CHAT', prompt: RACCOLTA } },
  { text: 'Leggi le notizie', action: { type: 'CHAT', prompt: RIASSUMI } },
];

test.afterEach(async ({ app }) => {
  await app.evaluate(() => { globalThis.__cancello?.('pensa').apri(); });
  await ripristinaModelli(app);
});

test('r1 la richiesta in coda che torna nel campo con la ricarica lascia il posto a un altro suggerimento', async ({ app }) => {
  test.setTimeout(60_000);
  const { page, campo, suggerimento } = await homeConSuggerimenti(app, VOCI);
  await copione(app, [{ pensa: ['Ci penso. '], ogni: 50, trattieni: ['pensa'], testo: 'Prima risposta.' }]);
  await campo.fill('prima domanda');
  await campo.press('Enter');
  await expect(page.locator('#stopBtn')).toBeVisible({ timeout: 5_000 });
  await suggerimento(VOCI[0].text).click();
  await campo.press('Enter');
  await expect(page.locator('.dash-bubble-attesa', { hasText: RACCOLTA })).toBeVisible({ timeout: 2_000 });
  await page.reload();
  await expect(campo).toHaveValue(RACCOLTA, { timeout: 10_000 });
  await lascia(app, 'pensa');
  await suggerimento(VOCI[1].text).click();
  await expect(campo).toHaveValue(RIASSUMI);
});

test('r1 la richiesta rimessa con Modifica dopo una ricarica lascia il posto, come prima della ricarica', async ({ app }) => {
  test.setTimeout(60_000);
  const { page, campo, suggerimento } = await homeConSuggerimenti(app, VOCI);
  await suggerimento(VOCI[0].text).click();
  await campo.press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Eccomi.' })).toBeVisible({ timeout: 15_000 });
  const mia = page.locator('#bubbles > .dash-bubble-user', { hasText: 'esempio.test' });
  const rimetti = async () => {
    await expect(mia).toBeVisible({ timeout: 15_000 });
    await mia.hover();
    await mia.getByRole('button', { name: 'Modifica' }).click();
    await expect(campo).toHaveValue(RACCOLTA);
    await suggerimento(VOCI[1].text).click();
  };
  await rimetti();
  await expect(campo).toHaveValue(RIASSUMI);
  await campo.fill('');
  await page.reload();
  await rimetti();
  await expect(campo).toHaveValue(RIASSUMI);
});

test('r1 una richiesta più vecchia rimessa con Modifica, senza ricarica, lascia il posto a un altro suggerimento', async ({ app }) => {
  test.setTimeout(60_000);
  const { page, campo, suggerimento } = await homeConSuggerimenti(app, VOCI);
  const risposte = page.locator('#bubbles > .dash-bubble-filo', { hasText: 'Eccomi.' });
  for (const [i, v] of VOCI.entries()) {
    await suggerimento(v.text).click();
    await campo.press('Enter');
    await expect(risposte).toHaveCount(i + 1, { timeout: 15_000 });
  }
  const prima = page.locator('#bubbles > .dash-bubble-user', { hasText: 'esempio.test' });
  await prima.hover();
  await prima.getByRole('button', { name: 'Modifica' }).click();
  await expect(campo).toHaveValue(RACCOLTA);
  await suggerimento(VOCI[1].text).click();
  await expect(campo).toHaveValue(RIASSUMI);
});
