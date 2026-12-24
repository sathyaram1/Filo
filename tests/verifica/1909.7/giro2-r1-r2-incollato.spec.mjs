// Verifica #1909.7, giro 2. r1: un comando scritto a mano vuole la parola perché nella casella era passato altro
// incollato. r2: nell'Editor un comando incollato vuole la parola senza dire che è perché l'hai incollato.
import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm } from '../../helpers/confirm.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const WIN = process.platform === 'win32';
const rmDi = (cosa) => (WIN ? `Remove-Item -Recurse -Force "${cosa}"` : `rm -rf "${cosa}"`);

async function home(app) {
  let win = null;
  await expect.poll(() => { win = app.windows().find((w) => w.url().startsWith('filo://newtab')) || null; return !!win; }, { timeout: 10_000 }).toBe(true);
  await expect(win.locator('#input')).toBeVisible({ timeout: 8_000 });
  await expect.poll(() => win.evaluate(() => window.SN_DASH_TERMINALE?.isEnabled?.() === true), { timeout: 8_000 }).toBe(true);
  return win;
}

function cartella() {
  const dir = cartellaTemporanea('filo-1909-7-');
  mkdirSync(path.join(dir, 'via'));
  writeFileSync(path.join(dir, 'ciao.js'), 'console.log(1);\n');
  return dir;
}

const appunti = (app, t) => app.evaluate(({ clipboard }, x) => clipboard.writeText(x), t);

async function domanda(page, campo) {
  await campo.press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  const s = await confirmState(page);
  await clickConfirm(page, 'cancel');
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
  return s;
}

async function campoEsegui(app, openTab, dir) {
  await app.evaluate(({ dialog }, pp) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: pp }); }, [path.join(dir, 'ciao.js')]);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.click('#docSwitch');
  await page.click('#docApriFile');
  await page.waitForURL(/codice\.html\?f=/);
  await page.waitForSelector('.cd-testo');
  await page.evaluate(() => window.__filoCodice.pannello().apri('clic'));
  const cmd = page.locator('.pd-pannello .cd-comando');
  await expect(cmd).toBeVisible({ timeout: 8_000 });
  return { page, cmd };
}

test('r1 home: incollato altro, selezionato tutto e scritto il comando a mano, basta un OK', async ({ app }) => {
  const dir = cartella();
  const page = await home(app);
  const input = page.locator('#input');
  const comando = `/${rmDi(path.join(dir, 'via'))}`;
  await appunti(app, 'ciao come stai');
  await input.focus();
  await page.keyboard.press('ControlOrMeta+V');
  await expect(input).toHaveValue('ciao come stai');
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type(comando);
  await expect(input).toHaveValue(comando);
  expect((await domanda(page, input)).hasInput, 'ogni lettera l\'ha battuta l\'utente').toBe(false);
  expect(existsSync(path.join(dir, 'via'))).toBe(true);
});

test('r1 home: scritto a mano, incollato altro per sbaglio e annullato, basta un OK', async ({ app }) => {
  const dir = cartella();
  const page = await home(app);
  const input = page.locator('#input');
  const comando = `/${rmDi(path.join(dir, 'via'))}`;
  await input.focus();
  await page.keyboard.type(comando);
  await appunti(app, ' xyz');
  await page.keyboard.press('ControlOrMeta+V');
  await expect(input).toHaveValue(`${comando} xyz`);
  await page.keyboard.press('ControlOrMeta+Z');
  await expect(input).toHaveValue(comando);
  expect((await domanda(page, input)).hasInput, 'il testo incollato non c\'è più').toBe(false);
  expect(existsSync(path.join(dir, 'via'))).toBe(true);
});

test('r1 editor: selezionato il comando incollato e riscritto a mano, basta un OK', async ({ app, openTab }) => {
  const dir = cartella();
  const { page, cmd } = await campoEsegui(app, openTab, dir);
  await appunti(app, 'node ciao.js --prova');
  await cmd.focus();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('ControlOrMeta+V');
  await expect(cmd).toHaveValue('node ciao.js --prova');
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type(rmDi('via'));
  await expect(cmd).toHaveValue(rmDi('via'));
  expect((await domanda(page, cmd)).hasInput, 'ogni lettera l\'ha battuta l\'utente').toBe(false);
  expect(existsSync(path.join(dir, 'via'))).toBe(true);
});

test('r2 editor: un comando incollato vuole la parola e il riquadro dice che è perché è incollato', async ({ app, openTab }) => {
  const dir = cartella();
  const { page, cmd } = await campoEsegui(app, openTab, dir);
  await appunti(app, rmDi('via'));
  await cmd.focus();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('ControlOrMeta+V');
  await expect(cmd).toHaveValue(rmDi('via'));
  const s = await domanda(page, cmd);
  expect(s.hasInput, 'incollato vuole la parola').toBe(true);
  expect(s.text).toContain('incollato o trascinato, non scritto tu');
  expect(existsSync(path.join(dir, 'via'))).toBe(true);
});
