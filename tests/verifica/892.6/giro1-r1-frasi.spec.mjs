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

test.skip(process.platform === 'win32', 'chmod esiste solo sulle shell POSIX');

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
