// #1705.1, dopo il riallineamento: il segno dell'incollato arrivato da main (#1909.7) e quello del suggerimento insieme.
import { test, expect } from '../../fixtures/electron.mjs';
import { homeConSuggerimenti, conversazioneCon, ripristinaModelli } from '../../helpers/suggerimentiHome.mjs';
import { copione, lascia } from '../../helpers/copione.mjs';

const AIUTO = 'Guarda cosa sai fare';
const NOTIZIE = 'Leggi le notizie';
const RIASSUMI = 'riassumimi le notizie di oggi';
const VOCI = [
  { text: AIUTO, action: { type: 'CHAT', prompt: '/help' } },
  { text: NOTIZIE, action: { type: 'CHAT', prompt: RIASSUMI } },
];
test.afterEach(async ({ app }) => {
  await app.evaluate(() => { globalThis.__cancello?.('pensa').apri(); });
  await ripristinaModelli(app);
});

test('una bozza incollata con un suggerimento, poi cambiato, svuotata e riportata, resta incollata e del modello', async ({ app }) => {
  const { page, campo, suggerimento } = await homeConSuggerimenti(app, VOCI);
  await app.evaluate(({ clipboard }) => clipboard.writeText('/echo incollato'));
  await campo.focus();
  await page.keyboard.press('ControlOrMeta+V');
  await expect(campo).toHaveValue('/echo incollato');
  await suggerimento(AIUTO).click();
  await suggerimento(NOTIZIE).click();
  const tutto = `/echo incollato ${RIASSUMI}`;
  await expect(campo).toHaveValue(tutto);
  await campo.press('ControlOrMeta+a');
  await campo.press('Delete');
  await expect(campo).toHaveValue('');
  await campo.press('ControlOrMeta+z');
  await expect(campo).toHaveValue(tutto);
  await campo.press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Eccomi.' })).toBeVisible({ timeout: 15_000 });
  const { messaggi, fonti } = await conversazioneCon(app, tutto);
  expect(messaggi[0]).toEqual({ role: 'user', text: tutto, daModello: true });
  expect(fonti).toContain('chat:testo-di-altri');
});

test('un comando in attesa che parte lascia nel campo la richiesta del suggerimento, che resta del modello e si cambia ancora', async ({ app }) => {
  test.setTimeout(60_000);
  const { page, campo, suggerimento } = await homeConSuggerimenti(app, VOCI);
  await copione(app, [{ pensa: ['Ci penso. '], ogni: 50, trattieni: ['pensa'], testo: 'Prima risposta.' }, { testo: 'So fare molte cose.' }]);
  await campo.fill('prima domanda');
  await campo.press('Enter');
  await expect(page.locator('#stopBtn')).toBeVisible({ timeout: 5_000 });
  await campo.fill('/help');
  await campo.press('Enter');
  await expect(page.locator('.dash-bubble-attesa')).toHaveCount(1);
  await suggerimento(NOTIZIE).click();
  await expect(campo).toHaveValue(RIASSUMI);
  await lascia(app, 'pensa');
  await expect(page.getByText('/home — torna in fondo al filo')).toHaveCount(1, { timeout: 15_000 });
  await expect(campo).toHaveValue(RIASSUMI);
  await suggerimento(AIUTO).click();
  await expect(campo).toHaveValue('/help');
  await campo.press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'So fare molte cose.' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('/home — torna in fondo al filo')).toHaveCount(1);
  expect((await conversazioneCon(app, 'prima domanda')).messaggi.filter((m) => m.role === 'user').at(-1)).toEqual({ role: 'user', text: '/help', daModello: true });
});
