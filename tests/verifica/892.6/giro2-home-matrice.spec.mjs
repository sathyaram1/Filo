// Verifica #892.6, giro 2: nella home, scritto a mano o incollato, Filo chiede quello che le frasi delle Preferenze dicono.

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

async function chiede(app, page, testo, incollato) {
  const input = page.locator('#input');
  // Un comando rifiutato torna nella barra: si svuota prima, come farebbe chi scrive il successivo.
  await input.fill('');
  if (incollato) {
    await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), testo);
    await input.focus();
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+V' : 'Control+V');
    await expect(input).toHaveValue(testo);
  } else {
    await input.fill(testo);
  }
  await input.press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  const st = await confirmState(page);
  await clickConfirm(page, 'cancel');
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0, { timeout: 5_000 });
  return st.hasInput ? 'parola' : 'ok';
}

test.skip(process.platform === 'win32', 'comandi POSIX');

test('home: mkdir, chmod e rm, scritti a mano e incollati', async ({ app }) => {
  const dir = cartellaTemporanea('filo-892-6-g2-');
  const script = path.join(dir, 's.sh');
  writeFileSync(script, '#!/bin/sh\necho ciao\n');
  const page = await newtabPage(app);
  const esiti = {};
  esiti['chmod scritto per primo'] = await chiede(app, page, `/chmod +x "${script}"`, false);
  for (const [nome, cmd] of [['mkdir', `/mkdir "${path.join(dir, 'nuova')}"`], ['chmod', `/chmod +x "${script}"`], ['rm', `/rm "${script}"`]]) {
    esiti[`${nome} scritto`] = await chiede(app, page, cmd, false);
    esiti[`${nome} incollato`] = await chiede(app, page, cmd, true);
  }
  expect(esiti).toEqual({
    'chmod scritto per primo': 'ok',
    'mkdir scritto': 'ok', 'mkdir incollato': 'ok',
    'chmod scritto': 'ok', 'chmod incollato': 'parola',
    'rm scritto': 'parola', 'rm incollato': 'parola',
  });
});
