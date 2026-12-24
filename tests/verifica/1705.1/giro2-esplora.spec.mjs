// #1705.1, giro 2: le sequenze attorno ai due suggerimenti che potrebbero costare parole all'utente.
import { test, expect } from '../../fixtures/electron.mjs';
import { homeConSuggerimenti, chiamateChat, ripristinaModelli } from '../../helpers/suggerimentiHome.mjs';

const APPUNTI = 'Riprendi i tuoi appunti';
const RACCOLTA = 'apri https://esempio.test/raccolta';
const NOTIZIE = 'Leggi le notizie';
const RIASSUMI = 'riassumimi le notizie di oggi';
const VOCI = [
  { text: APPUNTI, action: { type: 'CHAT', prompt: RACCOLTA } },
  { text: NOTIZIE, action: { type: 'CHAT', prompt: RIASSUMI } },
];

test.afterEach(async ({ app }) => { await ripristinaModelli(app); });

test('annulla dopo due suggerimenti, richiesta ritoccata, comando scritto dopo l\'invio', async ({ app }) => {
  const { page, campo, suggerimento } = await homeConSuggerimenti(app, VOCI);
  const v = () => campo.inputValue();
  const out = {};
  await campo.pressSequentially('ricordami il pane');
  await suggerimento(APPUNTI).click();
  out.uno = await v();
  await campo.press('ControlOrMeta+z');
  out.annullaDopoUno = await v();
  await campo.press('ControlOrMeta+a'); await campo.press('Delete');
  await campo.pressSequentially('ricordami il pane');
  await suggerimento(APPUNTI).click();
  await suggerimento(NOTIZIE).click();
  out.due = await v();
  await campo.press('ControlOrMeta+z');
  out.annullaDopoDue = await v();

  await campo.press('ControlOrMeta+a'); await campo.press('Delete');
  await suggerimento(APPUNTI).click();
  await campo.press('Backspace');
  await suggerimento(NOTIZIE).click();
  out.ritoccata = await v();

  // Riga a capo e bozza dopo.
  await campo.press('ControlOrMeta+a'); await campo.press('Delete');
  await campo.pressSequentially('prima');
  await campo.press('Shift+Enter');
  await suggerimento(APPUNTI).click();
  await campo.press('Shift+Enter');
  await campo.pressSequentially('dopo');
  await suggerimento(NOTIZIE).click();
  out.righe = await v();
  await campo.press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Eccomi.' })).toBeVisible({ timeout: 15_000 });
  const n = await chiamateChat(app);
  // Dopo l'invio il campo è dell'utente: un comando suo si esegue, e un suggerimento non tocca la bozza uguale.
  await campo.pressSequentially(RIASSUMI);
  await suggerimento(APPUNTI).click();
  out.dopoInvio = await v();
  await campo.press('ControlOrMeta+a'); await campo.press('Delete');
  await campo.pressSequentially('/help');
  await campo.press('Enter');
  await expect(page.getByText('/home — torna in fondo al filo')).toHaveCount(1);
  expect(await chiamateChat(app)).toBe(n);
  console.log(JSON.stringify(out, null, 1));
  expect(out.righe).toBe(`prima\n${RIASSUMI}\ndopo`);
  expect(out.dopoInvio).toBe(`${RIASSUMI} ${RACCOLTA}`);
  await page.screenshot({ path: 'tests/.shots/giro2.png' });
});
