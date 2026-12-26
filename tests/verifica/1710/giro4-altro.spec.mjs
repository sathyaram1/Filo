// Verifica #1710, giro 4: esplorazione (si cancella se non tiene un rilievo).
import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, clickConfirm, confirmState, confirmText } from '../../helpers/confirm.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const SEC = 'filo://security/security.html';
const S = 'tests/.shots/v1710g4-';
const disco = (app) => app.evaluate(async () => (
  await process.mainModule.require(`${process.cwd()}/src/main/services/cronologiaAppunti.js`).leggi()).map((v) => `${v.type === 'image' ? 'IMG' : v.text}${v.nascosta ? '*' : ''}`));
const azione = (app, a, o) => app.evaluate((_e, [x, y]) => globalThis.SN_EXECUTE_FILO_ACTION(x, y), [a, o || {}]);

for (const tieni of [true, false]) {
  test(`copiare un'immagine a cronologia ${tieni ? 'accesa' : 'spenta'}`, async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    await app.evaluate((_e, t) => globalThis.SN_STORAGE.updateSettings({ security: { cronologiaAppunti: t } }), tieni);
    const page = await testServer.openReady(openTab, '<body style="padding:60px"><img id="i" width="120" height="120"><script>const c=document.createElement("canvas");c.width=c.height=120;const g=c.getContext("2d");g.fillStyle="#c50";g.fillRect(0,0,120,120);g.fillStyle="#fff";g.fillRect(20,20,40,40);i.src=c.toDataURL("image/png")</script>');
    await page.locator('#i').click({ button: 'right' });
    await menuDi(page).icona('copy').first().click();
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `${S}img-${tieni}.png` });
    console.log(tieni, await disco(app), await page.locator('body').innerText());
    if (tieni) {
      const r = await azione(app, { type: 'TOGLI_APPUNTI', tipo: 'immagine' }, { richiesta: 'togli l\'immagine che ho copiato' });
      console.log(JSON.stringify(r), await disco(app));
      const sec = await openTab(SEC);
      await sec.locator('#sec-clip-hidden-btn').click();
      await sec.waitForTimeout(500);
      await sec.locator('#sec-clipboard').screenshot({ path: `${S}img-nascosta.png` });
    }
  });
}

test('in chat: esporta oltre i 4 GB dice cosa è successo', async ({ app }, info) => {
  test.setTimeout(90_000);
  const page = await home(app);
  const dove = join(info.outputPath(), 'b.zip');
  await app.evaluate(({ dialog }, p) => {
    process.mainModule.require(`${process.cwd()}/src/main/services/ilFilo.js`).esporta = async () => [{ length: 2 ** 32, toString: () => '' }];
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: p });
  }, dove);
  await modelloFinto(app, [{ toolCalls: [{ id: 'e1', name: 'PULSANTE_PREFERENZE', arguments: JSON.stringify({ pulsante: 'esporta_dati' }) }] }, { text: 'RISPOSTA esporta' }]);
  await chiedi(page, 'esporta i miei dati');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'RISPOSTA esporta' }).first()).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(800);
  if (await page.locator(CONFIRM_HOST).count()) { console.log((await confirmState(page)).text); await clickConfirm(page, 'ok'); }
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${S}chat-esporta.png` });
  console.log('letto', (await app.evaluate(() => JSON.stringify(globalThis.__chatFinta_calls.at(-1)))).slice(-700));
  expect(existsSync(dove)).toBe(false);
  await ripristina(app);
});

test('importare le pagine appena cancellate: cosa dice', async ({ app, openTab }, info) => {
  test.setTimeout(120_000);
  const zip = join(info.outputPath(), 'b.zip');
  await app.evaluate(async ({ dialog }, z) => {
    const E = globalThis.SN_FILO_EVENTI;
    const righe = [];
    for (let i = 0; i < 40; i++) righe.push(E.riga(E.crea(E.TIPI.NAVIGAZIONE, { url: `https://sito.example/${i}`, titolo: `P${i}` }, { dispositivo: 'prova' })));
    await globalThis.SN_IL_FILO.importa(righe.join(''));
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: z });
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [z] });
  }, zip);
  const pagine = () => app.evaluate(async () => (await globalThis.SN_IL_FILO.pagine()).filter((p) => p.url.includes('sito.example')).length);
  const sec = await openTab(SEC);
  await sec.locator('#sec-export-btn').click();
  await expect.poll(() => existsSync(zip), { timeout: 30_000 }).toBe(true);
  await sec.locator('#sec-visite-tutto').click();
  await clickConfirm(sec, 'ok');
  await expect.poll(pagine).toBe(0);
  await sec.locator('#sec-import-btn').click();
  await expect(sec.locator(CONFIRM_HOST)).toBeVisible({ timeout: 30_000 });
  console.log(await confirmText(sec));
  await clickConfirm(sec, 'ok');
  await expect(sec.locator('#sec-import-hint')).toHaveClass(/sn-show/, { timeout: 15_000 });
  console.log('dopo:', await sec.locator('#sec-import-hint').textContent(), await pagine());
});
