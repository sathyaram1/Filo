// #1705.1, dopo il riallineamento a main: i passi della segnalazione e le sequenze che potrebbero costare parole all'utente.
import { test, expect } from '../../fixtures/electron.mjs';
import { homeConSuggerimenti, ripristinaModelli, chiamateChat, conversazioneCon } from '../../helpers/suggerimentiHome.mjs';
import { copione, lascia } from '../../helpers/copione.mjs';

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
  await app.evaluate(() => { globalThis.__cancello?.('pensa')?.apri(); });
  await ripristinaModelli(app);
});

test('esplora: campo', async ({ app }) => {
  test.setTimeout(90_000);
  const { page, campo, suggerimento } = await homeConSuggerimenti(app, VOCI);
  const v = () => campo.inputValue();
  const out = {};
  const vuota = async () => { await campo.press('ControlOrMeta+a'); await campo.press('Delete'); };
  await suggerimento(APPUNTI).click(); out.primo = await v();
  const t0 = Date.now(); await suggerimento(NOTIZIE).click(); out.secondo = await v(); out.ms = Date.now() - t0;
  await page.screenshot({ path: 'tests/.shots/giro4.png' });
  await vuota();
  await campo.pressSequentially('ricordami il pane');
  await suggerimento(APPUNTI).click();
  await campo.press('End');
  await campo.pressSequentially(' stasera');
  await suggerimento(NOTIZIE).click(); out.bozza = await v();
  for (let i = 1; i <= 3; i++) { await campo.press('ControlOrMeta+z'); out[`annulla${i}`] = await v(); }
  await vuota();
  await suggerimento(APPUNTI).click();
  await campo.press('Home');
  for (let i = 0; i < 5; i++) await campo.press('ArrowRight');
  await campo.pressSequentially('subito ');
  out.ritoccata = await v();
  await suggerimento(NOTIZIE).click(); out.ritoccataPoi = await v();
  await vuota();
  // Il caso del secondo rilievo: comando con la barra, cresciuto, svuotato, riportato.
  await suggerimento(AIUTO).click();
  await campo.press('End'); await campo.pressSequentially(' ora');
  await vuota();
  await campo.press('ControlOrMeta+z'); out.riportato = await v();
  await campo.press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Eccomi.' })).toBeVisible({ timeout: 15_000 });
  out.conv = await conversazioneCon(app, '/help ora');
  out.elencoComandi = await page.getByText('/home — torna in fondo al filo').count();
  const n = await chiamateChat(app);
  await campo.pressSequentially('/help'); await campo.press('Enter');
  await expect(page.getByText('/home — torna in fondo al filo')).toHaveCount(1);
  out.nuoveChiamate = (await chiamateChat(app)) - n;
  console.log(`ESITO ${JSON.stringify(out, null, 1)}`);
});

test('esplora: due suggerimenti mentre Filo risponde', async ({ app }) => {
  test.setTimeout(90_000);
  const { page, campo, suggerimento } = await homeConSuggerimenti(app, VOCI);
  await copione(app, [{ pensa: ['Ci penso. '], ogni: 50, trattieni: ['pensa'], testo: 'Prima risposta.' }, { testo: 'Seconda.' }]);
  await campo.fill('prima domanda'); await campo.press('Enter');
  await expect(page.locator('#stopBtn')).toBeVisible({ timeout: 5_000 });
  await suggerimento(APPUNTI).click();
  await suggerimento(AIUTO).click();
  await expect(campo).toHaveValue('/help');
  await campo.press('Enter');
  await expect(page.locator('.dash-bubble-attesa')).toHaveCount(1);
  await suggerimento(NOTIZIE).click();
  await expect(campo).toHaveValue(RIASSUMI);
  await lascia(app, 'pensa');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Seconda.' }).first()).toBeVisible({ timeout: 15_000 });
  await expect(campo).toHaveValue(RIASSUMI);
  console.log(`ESITO2 ${JSON.stringify(await conversazioneCon(app, 'prima domanda'))} comandi=${await page.getByText('/home — torna in fondo al filo').count()}`);
});
