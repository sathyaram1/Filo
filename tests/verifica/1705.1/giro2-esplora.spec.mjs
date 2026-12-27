// #1705.1, giro 2: esplorazione delle sequenze che potrebbero costare parole all'utente.
import { test, expect } from '../../fixtures/electron.mjs';
import { homeConSuggerimenti, ripristinaModelli, chiamateChat, conversazioneCon } from '../../helpers/suggerimentiHome.mjs';

const APPUNTI = 'Riprendi i tuoi appunti';
const RACCOLTA = 'apri https://esempio.test/raccolta';
const NOTIZIE = 'Leggi le notizie';
const RIASSUMI = 'riassumimi le notizie di oggi';
const VOCI = [
  { text: APPUNTI, action: { type: 'CHAT', prompt: RACCOLTA } },
  { text: NOTIZIE, action: { type: 'CHAT', prompt: RIASSUMI } },
];
test.afterEach(async ({ app }) => { await ripristinaModelli(app); });

test('esplora', async ({ app }) => {
  const { page, campo, suggerimento } = await homeConSuggerimenti(app, VOCI);
  const v = () => campo.inputValue();
  const out = {};
  const vuota = async () => { await campo.press('ControlOrMeta+a'); await campo.press('Delete'); };
  await campo.pressSequentially('ricordami il pane');
  await suggerimento(APPUNTI).click();
  out.uno = await v();
  await suggerimento(NOTIZIE).click();
  out.due = await v();
  await campo.pressSequentially(' stasera');
  out.scritto = await v();
  await suggerimento(APPUNTI).click();
  out.tre = await v();
  for (let i = 1; i <= 4; i++) { await campo.press('ControlOrMeta+z'); out[`annulla${i}`] = await v(); }
  await vuota();
  // Il cursore a metà della bozza.
  await campo.pressSequentially('compra il pane');
  await suggerimento(APPUNTI).click();
  await campo.press('Home');
  await campo.pressSequentially('poi ');
  await suggerimento(NOTIZIE).click();
  out.davanti = await v();
  await vuota();
  // Un testo incollato dall'utente dopo il suggerimento, e un invio con tutti e due.
  await suggerimento(APPUNTI).click();
  await suggerimento(NOTIZIE).click();
  await suggerimento(NOTIZIE).click();
  out.stesso = await v();
  await page.screenshot({ path: 'tests/.shots/giro2.png' });
  await campo.press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Eccomi.' })).toBeVisible({ timeout: 15_000 });
  const n = await chiamateChat(app);
  out.conv = await conversazioneCon(app, RIASSUMI);
  await campo.pressSequentially(RIASSUMI);
  await suggerimento(APPUNTI).click();
  out.dopoInvio = await v();
  await vuota();
  await campo.pressSequentially('/help');
  await campo.press('Enter');
  await expect(page.getByText('/home — torna in fondo al filo')).toHaveCount(1);
  expect(await chiamateChat(app)).toBe(n);
  console.log(`ESITO ${JSON.stringify(out, null, 1)}`);
});
