// #1710 giro 1, rilievi 2, 3 e 4: Invio due volte su «Rimetti», le frasi al singolare, la pagina che nega le nascoste.
import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, confirmText, clickConfirm } from '../../helpers/confirm.mjs';

const SEC = 'filo://security/security.html';
const push = (app, text) => app.evaluate(async (_e, t) => {
  await globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.PUSH_CLIPBOARD_ENTRY, entry: { type: 'text', text: t } }, { url: 'filo://security/security.html' });
  await new Promise((r) => setTimeout(r, 3));
}, text);
const disco = (app) => app.evaluate(async () => (
  await process.mainModule.require(`${process.cwd()}/src/main/services/cronologiaAppunti.js`).leggi()).map((v) => `${v.text}${v.nascosta ? '*' : ''}`));
const azione = (app, a, o) => app.evaluate((_e, [x, y]) => globalThis.SN_EXECUTE_FILO_ACTION(x, y), [a, o || {}]);

test('r2 un secondo Invio dopo «Rimetti» non cancella la voce appena rimessa', async ({ app, openTab }) => {
  for (const x of ['uno', 'due', 'tre']) await push(app, x);
  await azione(app, { type: 'TOGLI_APPUNTI', query: 'due' }, { richiesta: 'togli due' });
  const sec = await openTab(SEC);
  await sec.locator('#sec-clip-hidden-btn').click();
  await sec.locator('.sn-clip-item button', { hasText: 'Rimetti' }).filter({ visible: true }).first().focus();
  await sec.keyboard.press('Enter');
  await expect.poll(() => disco(app)).toEqual(['tre', 'due', 'uno']);
  await sec.waitForTimeout(300);
  await sec.keyboard.press('Enter');
  await sec.waitForTimeout(700);
  expect(await disco(app)).toEqual(['tre', 'due', 'uno']);
});

test('r3 una cosa sola: la conferma è al singolare', async ({ app, openTab }) => {
  await app.evaluate(async () => {
    const ora = new Date().toISOString();
    await globalThis.SN_ARCHIVED_TABS.archive({ url: 'https://oggi.test/a', title: 'Chiusa oggi', openedAt: ora, closedAt: ora });
  });
  await push(app, 'Kx82mPq!vZ');
  await push(app, 'altro');
  const togli = await azione(app, { type: 'TOGLI_APPUNTI', tipo: 'password', per_sempre: true }, { richiesta: 'cancella per sempre la password dagli appunti' });
  expect.soft(togli.describe).not.toContain('Spariscono');
  const sec = await openTab(SEC);
  await sec.locator('#sec-visite-oggi').click();
  await expect(sec.locator(CONFIRM_HOST)).toBeVisible();
  const t = await confirmText(sec);
  await clickConfirm(sec, 'cancel');
  expect(t).toContain('la scheda chiusa');
  expect(t).not.toContain('Filo non le ricorderà');
});

test('r4 con le voci solo nascoste la pagina non dice che non si è copiato niente', async ({ app, openTab }) => {
  await push(app, 'Kx82mPq!vZ');
  await azione(app, { type: 'TOGLI_APPUNTI', tipo: 'password' }, { richiesta: 'togli la password' });
  const sec = await openTab(SEC);
  await expect(sec.locator('#sec-clip-hidden-btn')).toBeVisible();
  await expect(sec.locator('#sec-clip-empty')).not.toContainText('nessun testo o immagine copiato');
});
