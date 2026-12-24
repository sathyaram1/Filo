// #1909.7, giro 1 — l'OK vale per un comando scritto a mano: una riga incollata che cancella vuole la parola «conferma»
// anche dall'Esegui dell'Editor (r1) e dopo «Modifica prima di eseguire» sotto un errore (r2).

import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, clickConfirm, confirmState, fillConfirmInput, scrollConfirmToEnd } from '../../helpers/confirm.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const rmDi = (p) => (process.platform === 'win32' ? `Remove-Item -Recurse -Force ${p}` : `rm -r ${p}`);

async function incolla(app, page, testo) {
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), testo);
  await page.keyboard.press('ControlOrMeta+V');
}

async function apriEsegui(app, openTab, dir) {
  const file = path.join(dir, 'ciao.js');
  writeFileSync(file, 'console.log("ciao");\n');
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, file);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.click('#docSwitch');
  await page.click('#docApriFile');
  await page.waitForURL(/codice\.html\?f=/);
  await page.waitForSelector('.cd-testo');
  await page.evaluate(() => { [...document.querySelectorAll('button')].find((b) => /esegui/i.test(b.title || b.getAttribute('aria-label') || b.textContent))?.click(); });
  const cmd = page.locator('.cd-comando').first();
  if (!(await cmd.isVisible().catch(() => false))) await page.keyboard.press('F5');
  await expect(cmd).toBeVisible({ timeout: 8_000 });
  return { page, cmd };
}

test('r1 nell\'Editor, un comando incollato in Esegui che cancella vuole la parola', async ({ app, openTab }) => {
  const dir = cartellaTemporanea('filo-1909-7-');
  const bersaglio = path.join(dir, 'via');
  mkdirSync(bersaglio);
  const { page, cmd } = await apriEsegui(app, openTab, dir);
  await cmd.click();
  await cmd.fill('');
  await incolla(app, page, rmDi(`"${bersaglio}"`));
  await expect(cmd).toHaveValue(rmDi(`"${bersaglio}"`));
  await page.keyboard.press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  const st = await confirmState(page);
  await page.screenshot({ path: 'tests/.shots/1909-7-editor.png' }).catch(() => {});
  expect(st.hasInput, `incollato nell'Editor: ${st.text}`).toBe(true);
  await clickConfirm(page, 'cancel');
  expect(existsSync(bersaglio)).toBe(true);
});

test('r2 incollato, fallito e rimesso nella barra con «Modifica prima di eseguire» resta incollato', async ({ app }) => {
  const dir = cartellaTemporanea('filo-1909-7-');
  const bersaglio = path.join(dir, 'Nome Cognome');
  mkdirSync(bersaglio);
  let page = null;
  await expect.poll(() => { page = app.windows().find((w) => w.url().startsWith('filo://newtab')) || null; return !!page; }).toBe(true);
  await expect.poll(() => page.evaluate(() => window.SN_DASH_TERMINALE?.isEnabled?.() === true), { timeout: 8_000 }).toBe(true);
  const input = page.locator('#input');
  await input.click();
  await incolla(app, page, `/${rmDi(bersaglio)}`);
  await expect(input).toHaveValue(/^\/(rm|Remove)/);
  await input.press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  expect((await confirmState(page)).hasInput, 'la prima volta vuole la parola').toBe(true);
  await fillConfirmInput(page, 'conferma');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'danger');
  const proposta = page.locator('.dash-term-proposta');
  await expect(proposta).toHaveCount(1, { timeout: 12_000 });
  await proposta.click({ button: 'right' });
  const menu = await menuDi(page);
  await menu.getByText('Modifica prima di eseguire').click();
  await expect(input).toHaveValue(/Nome Cognome"/);
  await input.press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  const st = await confirmState(page);
  expect(st.hasInput, `rimesso nella barra: ${st.text}`).toBe(true);
  await clickConfirm(page, 'cancel');
  expect(existsSync(bersaglio)).toBe(true);
});
