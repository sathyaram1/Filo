// Verifica #892.6, giro 1: le frasi delle Preferenze contro quello che Filo chiede davvero a un comando incollato,
// e la casella del testo di un comando in coda.

import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm } from '../../helpers/confirm.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

async function newtabPage(app) {
  let win = null;
  await expect.poll(() => {
    win = app.windows().find((w) => w.url().startsWith('filo://newtab')) || null;
    return Boolean(win);
  }, { timeout: 10_000 }).toBe(true);
  await win.waitForLoadState('domcontentloaded');
  await expect(win.locator('#input')).toBeVisible({ timeout: 8_000 });
  await expect.poll(() => win.evaluate(() => window.SN_DASH_TERMINALE?.isEnabled?.() === true), { timeout: 8_000 }).toBe(true);
  return win;
}

async function incolla(app, page, testo) {
  const input = page.locator('#input');
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), testo);
  await input.focus();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+V' : 'Control+V');
  await expect(input).toHaveValue(testo);
  await input.press('Enter');
}

// Scritto a mano; se Filo chiede un OK lo dà: qui conta la coda, non la domanda.
async function lancia(page, comando, quanti) {
  const input = page.locator('#input');
  await input.fill(comando);
  await input.press('Enter');
  await expect.poll(async () => (await page.locator('.dash-term-cmd').count()) === quanti
    || (await page.locator(CONFIRM_HOST).count()) > 0, { timeout: 10_000 }).toBe(true);
  if ((await page.locator(CONFIRM_HOST).count()) > 0) {
    await page.evaluate(() => window.SN_CONFIRM_UI._test.scrollToEnd());
    await clickConfirm(page, 'ok');
  }
  await expect(page.locator('.dash-term-cmd')).toHaveCount(quanti, { timeout: 10_000 });
}

test.skip(process.platform === 'win32', 'chmod e la casella del testo al comando esistono solo sulle shell POSIX');

test('r1 un comando incollato che rende eseguibile uno script: chiede quello che le Preferenze promettono', async ({ app }) => {
  const dir = cartellaTemporanea('filo-892-6-');
  const script = path.join(dir, 'script-892.sh');
  writeFileSync(script, '#!/bin/sh\necho ciao\n');
  const page = await newtabPage(app);
  const frasi = await app.evaluate(() => globalThis.SN_AUTONOMIA.FRASI_TERMINALE);

  await incolla(app, page, `/chmod +x "${script}"`);
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  const st = await confirmState(page);
  await page.screenshot({ path: 'tests/.shots/892-6-giro1-chmod-incollato.png' }).catch(() => {});
  // Le Preferenze dicono: «prima di cambiare qualcosa ti chiede un OK», e la parola solo per un comando che non
  // riconosce. chmod Filo lo riconosce e cambia qualcosa: o chiede un OK, o le frasi dicono che qui vuole la parola.
  const frasiDiconoParola = /permess|eseguibil|programm|installa/i.test(`${frasi.normale} ${frasi.home}`);
  expect(st.hasInput === false || frasiDiconoParola,
    `chiesta la parola «conferma», ma le Preferenze promettono un OK: «${frasi.normale}»`).toBe(true);
  await clickConfirm(page, 'cancel');
});

test('un comando in coda: la casella compare quando parte, il testo arriva a lui e lo Stop toglie solo lui', async ({ app }) => {
  const page = await newtabPage(app);
  const input = page.locator('#input');

  await input.fill('/sleep 4; echo primo-finito-892');
  await input.press('Enter');
  await expect(page.locator('.dash-term-cmd')).toHaveCount(1, { timeout: 10_000 });
  await input.fill('/head -n 1');
  await input.press('Enter');
  await expect(page.locator('.dash-term-cmd')).toHaveCount(2, { timeout: 10_000 });
  const uscite = page.locator('.dash-term');
  const casella2 = uscite.nth(1).locator('.dash-term-stdin');
  await expect(casella2, 'il secondo è in coda: niente casella').toBeHidden();

  await expect(uscite.nth(0)).toContainText('primo-finito-892', { timeout: 15_000 });
  await expect(casella2, 'partito il secondo, la casella c\'è').toBeVisible({ timeout: 10_000 });
  await casella2.fill('riga-al-secondo-892');
  await casella2.press('Enter');
  await expect(uscite.nth(1).locator('.dash-term-controls')).toHaveCount(0, { timeout: 10_000 });
  const testo1 = await uscite.nth(0).innerText();
  expect(testo1, 'sotto il primo nessuna riga scartata').not.toMatch(/non ha letto/);
  const testo2 = await uscite.nth(1).innerText();
  expect((testo2.match(/riga-al-secondo-892/g) || []).length, 'il secondo l\'ha letta e ristampata').toBeGreaterThanOrEqual(2);
  expect(testo2).not.toMatch(/non ha letto/);

  // Stop su un comando in coda: il primo continua.
  await input.fill('/sleep 3; echo ancora-vivo-892');
  await input.press('Enter');
  await expect(page.locator('.dash-term-cmd')).toHaveCount(3, { timeout: 10_000 });
  await input.fill('/echo mai-892');
  await input.press('Enter');
  await expect(page.locator('.dash-term-cmd')).toHaveCount(4, { timeout: 10_000 });
  await uscite.nth(3).locator('.dash-term-stop').click();
  await expect(uscite.nth(2)).toContainText('ancora-vivo-892', { timeout: 15_000 });
  await expect(uscite.nth(3)).not.toContainText('mai-892');
  await page.screenshot({ path: 'tests/.shots/892-6-giro1-coda.png' }).catch(() => {});
});
