// Verifica #1710, giro 3: esplorazione (si cancella se non tiene un rilievo).
import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, clickConfirm, confirmText } from '../../helpers/confirm.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { existsSync, statSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SEC = 'filo://security/security.html';
const S = 'tests/.shots/v1710g3-';
const push = (app, entry) => app.evaluate(async (_e, e) => {
  await globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.PUSH_CLIPBOARD_ENTRY, entry: typeof e === 'string' ? { type: 'text', text: e } : e }, { url: 'filo://security/security.html' });
  await new Promise((r) => setTimeout(r, 3));
}, entry);
const disco = (app) => app.evaluate(async () => (
  await process.mainModule.require(`${process.cwd()}/src/main/services/cronologiaAppunti.js`).leggi()).map((v) => `${v.type === 'image' ? 'IMG' : v.text}${v.nascosta ? '*' : ''}`));
const azione = (app, a, o) => app.evaluate((_e, [x, y]) => globalThis.SN_EXECUTE_FILO_ACTION(x, y), [a, o || {}]);
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAIAAAACUFjqAAAAEklEQVR4nGP4z8CABzGMSjNgCRYAt8pjnQuW8k0AAAAASUVORK5CYII=';

test('spenta: Copia immagine dal menu non aggiunge; il menu Incolla mostra ancora le voci di prima', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await push(app, 'di prima');
  await push(app, 'da nascondere');
  await azione(app, { type: 'TOGLI_APPUNTI', query: 'nascondere' }, { richiesta: 'togli dagli appunti da nascondere' });
  const sec = await openTab(SEC);
  await sec.locator('#sec-clip-tieni').click();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).security.cronologiaAppunti)).toBe(false);
  const page = await testServer.openReady(openTab, `<body style="padding:60px"><img id="i" src="${PNG}" width="120" height="120"><br><textarea id="ta" rows="4" cols="40"></textarea>`);
  await page.locator('#i').click({ button: 'right' });
  await page.waitForTimeout(600);
  const m = menuDi(page);
  await page.screenshot({ path: `${S}menu-img.png` });
  await m.icona('copy').first().click().catch((e) => console.log('icona copy', e.message.slice(0, 100)));
  await page.waitForTimeout(1200);
  console.log('dopo immagine', await disco(app));
  expect(await disco(app)).toEqual(['da nascondere*', 'di prima']);
  await page.locator('#ta').click({ button: 'right' });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${S}menu-incolla.png` });
  await page.keyboard.press('Escape');
});

test('filo sopra un blocco: esporta con chiave copiata nel filo e negli appunti, reimporta dalla pagina', async ({ app, openTab }, info) => {
  test.setTimeout(240_000);
  const CH = ['sk', 'or', 'v1', 'a1b2c3d4'.repeat(8)].join('-');
  const zip = join(info.outputPath(), 'b.zip');
  await app.evaluate(async ({ dialog }, [k, z]) => {
    await globalThis.SN_STORAGE.updateSettings({ apiKeys: { openrouter: k } });
    const E = globalThis.SN_FILO_EVENTI;
    const righe = [];
    const pieno = 'però così più lungo àèìòù 😀 '.repeat(60);
    for (let i = 0; i < 4000; i++) righe.push(E.riga(E.crea(E.TIPI.NAVIGAZIONE, { url: `https://sito.example/${i}`, titolo: `P${i} ${i % 900 === 7 ? k : ''} ${pieno}` }, { dispositivo: 'prova' })));
    await globalThis.SN_IL_FILO.importa(righe.join(''));
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: z });
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [z] });
  }, [CH, zip]);
  await push(app, `la mia chiave ${CH}`);
  await push(app, 'nascosta1');
  await azione(app, { type: 'TOGLI_APPUNTI', query: 'nascosta1' }, { richiesta: 'togli nascosta1' });
  const pagine = () => app.evaluate(async () => (await globalThis.SN_IL_FILO.pagine()).filter((p) => p.url.includes('sito.example')).length);
  const prima = await pagine();
  const sec = await openTab(SEC);
  await sec.locator('#sec-export-btn').click();
  await expect.poll(() => existsSync(zip), { timeout: 60_000 }).toBe(true);
  await expect(sec.locator('#sec-export-hint')).toHaveClass(/sn-show/);
  console.log('export', prima, statSync(zip).size, await sec.locator('#sec-export-hint').textContent());
  expect(readFileSync(zip).includes(CH)).toBe(false);
  await app.evaluate(async () => {
    const r = await globalThis.SN_EXECUTE_FILO_ACTION({ type: 'CANCELLA_PAGINE', periodo: 'tutto' }, { richiesta: 'cancella tutta la cronologia' });
    globalThis.__r = r;
    await globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.CLEAR_CLIPBOARD_HISTORY, ancheNascoste: true }, { url: 'filo://security/security.html' });
  });
  console.log('chat cancella', JSON.stringify(await app.evaluate(() => globalThis.__r)).slice(0, 500));
  await sec.locator('#sec-visite-tutto').click();
  console.log(await confirmText(sec));
  await sec.screenshot({ path: `${S}cancella-tutto.png` });
  await clickConfirm(sec, 'ok').catch(async (e) => { console.log(e.message.slice(0, 200)); await clickConfirm(sec, 'danger'); });
  await expect.poll(pagine, { timeout: 30_000 }).toBe(0);
  await sec.locator('#sec-import-btn').click();
  await expect(sec.locator(CONFIRM_HOST)).toBeVisible({ timeout: 60_000 });
  console.log('import', await confirmText(sec));
  await sec.screenshot({ path: `${S}import.png` });
  await clickConfirm(sec, 'ok');
  await expect.poll(pagine, { timeout: 60_000 }).toBe(prima);
  await sec.waitForTimeout(800);
  console.log('appunti', await disco(app));
  await sec.screenshot({ path: `${S}dopo-import.png` });
});
