// Verifica #1710, giro 4: esplorazione dal menu «Incolla» e dalla chat (si cancella se non tiene un rilievo).
import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, clickConfirm, confirmState, confirmText } from '../../helpers/confirm.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { apriCronologia, cliccaNellaCronologia, confermaDellaCronologia } from '../../helpers/cronologiaAppunti.mjs';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const SEC = 'filo://security/security.html';
const S = 'tests/.shots/v1710g4-';
const push = (app, text) => app.evaluate(async (_e, t) => {
  await globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.PUSH_CLIPBOARD_ENTRY, entry: { type: 'text', text: t } }, { url: 'filo://security/security.html' });
  await new Promise((r) => setTimeout(r, 3));
}, text);
const disco = (app) => app.evaluate(async () => (
  await process.mainModule.require(`${process.cwd()}/src/main/services/cronologiaAppunti.js`).leggi()).map((v) => `${v.text}${v.nascosta ? '*' : ''}`));
const azione = (app, a, o) => app.evaluate((_e, [x, y]) => globalThis.SN_EXECUTE_FILO_ACTION(x, y), [a, o || {}]);
const chiama = (name, args) => ({ toolCalls: [{ id: `x${Math.random()}`, name, arguments: JSON.stringify(args) }] });

test('la nascosta non sta nel menu «Incolla»; svuotare da lì la lascia, dalla Sicurezza no e lo dice', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  for (const x of ['Kx82mPq!vZ', 'la spesa', 'altro']) await push(app, x);
  await azione(app, { type: 'TOGLI_APPUNTI', tipo: 'password' }, { richiesta: 'togli la password' });
  const page = await testServer.openReady(openTab, '<body style="padding:40px"><textarea id="ta" rows="4" cols="40"></textarea>');
  const st = await apriCronologia(app, page, '#ta');
  expect(st.voci.map((v) => v.testo)).toEqual(['altro', 'la spesa']);
  await cliccaNellaCronologia(page, st.svuota);
  const strato = await confermaDellaCronologia(page);
  console.log('menu:', await confirmText(strato));
  await page.waitForTimeout(700);
  await clickConfirm(strato, 'ok');
  await expect.poll(() => disco(app)).toEqual(['Kx82mPq!vZ*']);
  await push(app, 'nuova');
  const sec = await openTab(SEC);
  await sec.locator('#sec-clip-clear').click();
  await expect(sec.locator(CONFIRM_HOST)).toBeVisible();
  console.log('sicurezza:', await confirmText(sec));
  await clickConfirm(sec, 'ok');
  await expect.poll(() => disco(app)).toEqual([]);
  await sec.waitForTimeout(400);
  await sec.locator('#sec-clipboard').screenshot({ path: `${S}svuotata.png` });
});

test('in chat: esporta oltre i 4 GB, togli tutto, «annulla», incognito', async ({ app, openTab }, info) => {
  test.setTimeout(180_000);
  const page = await home(app);
  const dove = join(info.outputPath(), 'b.zip');
  await app.evaluate(({ dialog }, p) => {
    const F = process.mainModule.require(`${process.cwd()}/src/main/services/ilFilo.js`);
    globalThis.__esporta = F.esporta;
    F.esporta = async () => [{ length: 2 ** 32, toString: () => '' }];
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: p });
  }, dove);
  await modelloFinto(app, [chiama('ESPORTA_DATI', {}), { text: 'RISPOSTA esporta' }]);
  await chiedi(page, 'esporta i miei dati');
  await page.waitForTimeout(1500);
  const b = page.locator('.dash-action-btn-primary').last();
  if (!(await page.locator(CONFIRM_HOST).count()) && await b.count()) await b.click();
  if (await page.locator(CONFIRM_HOST).count()) { console.log((await confirmState(page)).text); await clickConfirm(page, 'ok'); }
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${S}chat-esporta.png` });
  console.log('letto', (await app.evaluate(() => JSON.stringify(globalThis.__chatFinta_calls.at(-1)))).slice(-900));
  console.log('schermo', (await page.locator('body').innerText()).slice(-700));
  expect(existsSync(dove)).toBe(false);
  await ripristina(app);

  for (const x of ['uno', 'https://example.org/x', 'Kx82mPq!vZ']) await push(app, x);
  await modelloFinto(app, [chiama('TOGLI_APPUNTI', { tutto: true }), { text: 'RISPOSTA togli' }]);
  await chiedi(page, 'svuota la cronologia degli appunti');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'RISPOSTA togli' })).toBeVisible({ timeout: 20_000 });
  expect(await page.locator(CONFIRM_HOST).count()).toBe(0);
  expect(await disco(app)).toEqual(['Kx82mPq!vZ*', 'https://example.org/x*', 'uno*']);
  console.log('letto', (await app.evaluate(() => JSON.stringify(globalThis.__chatFinta_calls.at(-1)))).slice(-700));
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${S}chat-togli-tutto.png` });
  await ripristina(app);
  // Conservativo: cosa chiede e cosa dice.
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ autonomia: { livello: 'conservativo' } }));
  await modelloFinto(app, [chiama('RIMETTI_APPUNTI', { tutto: true }), { text: 'RISPOSTA rimetti' }]);
  await chiedi(page, 'rimettile');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'RISPOSTA rimetti' })).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(600);
  console.log('conservativo riquadro', await page.locator(CONFIRM_HOST).count(), await disco(app));
  await page.screenshot({ path: `${S}chat-rimetti.png` });
  await ripristina(app);
});

test('interruttore spento a parole e dalla ricerca delle impostazioni; la lista dice il vero', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const r = await azione(app, { type: 'IMPOSTA_PREFERENZA', chiave: 'cronologia_appunti', valore: 'false' }, { richiesta: 'spegni la cronologia degli appunti' });
  console.log(JSON.stringify(r).slice(0, 900));
  await push(app, 'non deve entrare');
  expect(await disco(app)).toEqual([]);
  const sec = await openTab(SEC);
  await expect(sec.locator('#sec-clip-tieni')).not.toBeChecked();
  await sec.locator('#sec-clipboard').scrollIntoViewIfNeeded();
  await sec.screenshot({ path: `${S}spenta-pagina.png` });
  console.log(await sec.locator('#sec-clipboard').innerText());
  await sec.locator('#sec-clip-tieni-label').click({ button: 'right' });
  await sec.waitForTimeout(700);
  await sec.screenshot({ path: `${S}spenta-destro.png` });
});
