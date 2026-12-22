// #1705.1, giro 1: i passi del feedback rifatti dalla home, con le parole della segnalazione.
import { test, expect } from '../../fixtures/electron.mjs';
import { homeConSuggerimenti, chiamateChat, ultimaDellUtente, ripristinaModelli, conversazioneCon } from '../../helpers/suggerimentiHome.mjs';
import { copione, lascia, testoDellaChiamata } from '../../helpers/copione.mjs';

const APPUNTI = 'Riprendi i tuoi appunti';
const RACCOLTA = 'apri https://esempio.test/raccolta';
const NOTIZIE = 'Leggi le notizie';
const RIASSUMI = 'riassumimi le notizie di oggi';
const AIUTO = 'Guarda cosa sai fare';
const VOCI = [
  { text: APPUNTI, action: { type: 'CHAT', prompt: RACCOLTA } },
  { text: NOTIZIE, action: { type: 'CHAT', prompt: RIASSUMI } },
  { text: AIUTO, action: { type: 'CHAT', prompt: '/help' } },
];

test.afterEach(async ({ app }) => {
  await app.evaluate(() => { globalThis.__cancello?.('pensa').apri(); });
  await ripristinaModelli(app);
});

test('chi cambia idea manda solo la seconda richiesta, e la bozza sua resta', async ({ app }) => {
  const { page, campo, suggerimento } = await homeConSuggerimenti(app, VOCI);
  await campo.pressSequentially('ricordami il pane');
  await suggerimento(APPUNTI).click();
  await expect(campo).toHaveValue(`ricordami il pane ${RACCOLTA}`);
  const t0 = Date.now();
  await suggerimento(NOTIZIE).click();
  await expect(campo).toHaveValue(`ricordami il pane ${RIASSUMI}`);
  test.info().annotations.push({ type: 'attesa', description: `cambiata in ${Date.now() - t0} ms` });

  await campo.press('ControlOrMeta+a');
  await campo.press('Backspace');
  await suggerimento(APPUNTI).click();
  await suggerimento(NOTIZIE).click();
  await suggerimento(APPUNTI).click();
  await suggerimento(NOTIZIE).click();
  await expect(campo).toHaveValue(RIASSUMI);
  await campo.press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Eccomi.' })).toBeVisible({ timeout: 15_000 });
  expect(await chiamateChat(app)).toBe(1);
  const partita = await ultimaDellUtente(app);
  expect(partita).toContain(RIASSUMI);
  expect(partita).not.toContain('esempio.test');
});

test('cresciuta di una parola, cancellata e riportata con Annulla, non si esegue come comando', async ({ app }) => {
  const { page, campo, suggerimento } = await homeConSuggerimenti(app, VOCI);
  await suggerimento(APPUNTI).click();
  await suggerimento(AIUTO).click();
  await expect(campo).toHaveValue('/help');
  await campo.press('ControlOrMeta+End');
  await campo.pressSequentially(' ora');
  await campo.press('ControlOrMeta+a');
  await campo.press('Delete');
  await expect(campo).toHaveValue('');
  await campo.press('ControlOrMeta+z');
  await expect(campo).toHaveValue('/help ora');
  await campo.press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Eccomi.' })).toBeVisible({ timeout: 15_000 });
  const { messaggi, fonti } = await conversazioneCon(app, '/help ora');
  expect(messaggi.find((m) => m.role === 'user')).toEqual({ role: 'user', text: '/help ora', daModello: true });
  expect(fonti).toContain('chat:suggerimento');
});

test('mentre Filo risponde, due suggerimenti e un Invio mettono in coda solo il secondo, come testo del modello', async ({ app }) => {
  test.setTimeout(60_000);
  const { page, campo, suggerimento } = await homeConSuggerimenti(app, VOCI);
  await copione(app, [{ pensa: ['Ci penso. '], ogni: 50, trattieni: ['pensa'], testo: 'Prima risposta.' }, { testo: 'Ecco le notizie.' }]);
  await campo.fill('prima domanda');
  await campo.press('Enter');
  await expect(page.locator('#stopBtn')).toBeVisible({ timeout: 5_000 });
  await suggerimento(APPUNTI).click();
  await suggerimento(NOTIZIE).click();
  await expect(campo).toHaveValue(RIASSUMI);
  await campo.press('Enter');
  await expect(page.locator('.dash-bubble-attesa', { hasText: RIASSUMI })).toBeVisible({ timeout: 2_000 });
  await lascia(app, 'pensa');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ecco le notizie.' })).toBeVisible({ timeout: 15_000 });
  const testi = (await app.evaluate(() => globalThis.__messaggi)).map(testoDellaChiamata);
  expect(testi.some((t) => t.includes('esempio.test'))).toBe(false);
  expect((await conversazioneCon(app, 'prima domanda')).messaggi.find((m) => m.text === RIASSUMI))
    .toEqual({ role: 'user', text: RIASSUMI, daModello: true });
});

test('esplora: annulla dopo il cambio, e una richiesta rimessa da Modifica', async ({ app }) => {
  const { page, campo, suggerimento } = await homeConSuggerimenti(app, VOCI);
  await campo.pressSequentially('ricordami il pane');
  await suggerimento(APPUNTI).click();
  await campo.pressSequentially(' stasera');
  await suggerimento(NOTIZIE).click();
  const visti = [await campo.inputValue()];
  for (let i = 0; i < 4; i++) { await campo.press('ControlOrMeta+z'); visti.push(await campo.inputValue()); }
  console.log('ANNULLA', JSON.stringify(visti));
  await campo.fill('');
  await suggerimento(APPUNTI).click();
  await campo.press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Eccomi.' })).toBeVisible({ timeout: 15_000 });
  const mia = page.locator('#bubbles > .dash-bubble-user', { hasText: 'esempio.test' });
  for (const ricarica of [false, true]) {
    if (ricarica) { await campo.fill(''); await page.reload(); await expect(mia).toBeVisible({ timeout: 15_000 }); }
    await mia.hover();
    await mia.getByRole('button', { name: 'Modifica' }).click();
    await suggerimento(NOTIZIE).click();
    console.log('MODIFICA', ricarica, JSON.stringify(await campo.inputValue()));
  }
});
