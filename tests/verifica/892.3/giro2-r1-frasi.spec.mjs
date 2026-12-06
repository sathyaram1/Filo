// Verifica #892.3, giro 2, rilievo 1: le Preferenze e la descrizione che usa Filo dicono che con Normale, per cambiare
// qualcosa, dopo testi di altri serve la parola «conferma», e che un comando incollato conta come scritto da altri.
// Un comando incollato che cambia qualcosa (crea una cartella) chiede invece solo un OK: frasi e comportamento divergono.

import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm } from '../../helpers/confirm.mjs';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..', '..');

function paragrafoPreferenze() {
  const html = readFileSync(path.join(ROOT, 'src', 'pages', 'preferences', 'preferences.html'), 'utf8');
  const i = html.indexOf('<section id="sec-terminal">');
  return html.slice(i, html.indexOf('</p>', i)).replace(/<[^>]+>/g, '');
}

const promette = (testo) => /cambiare qualcosa[^.]*«conferma» se[^.]*(letto|scritte da altri)/.test(testo)
  && /incollato o trascinato[^.]*conta come scritto da altri/.test(testo);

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

test('r1 un comando incollato che cambia qualcosa chiede quello che le frasi promettono', async ({ app }) => {
  const nuova = path.join(os.homedir(), `filo-892-3-giro2-${Date.now()}`);
  const comando = process.platform === 'win32' ? `/New-Item -ItemType Directory "${nuova}"` : `/mkdir "${nuova}"`;
  const page = await newtabPage(app);
  const input = page.locator('#input');
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), comando);
  await input.focus();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+V' : 'Control+V');
  await expect(input).toHaveValue(comando);
  await input.press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  const domanda = await confirmState(page);
  await clickConfirm(page, 'cancel');

  const manifesto = await app.evaluate(() => globalThis.SN_CAPABILITIES.CAPABILITIES.find((c) => c.id === 'terminal-mode').desc);
  for (const [dove, testo] of [['Preferenze', paragrafoPreferenze()], ['descrizione che usa Filo', manifesto]]) {
    expect.soft(promette(testo) && !domanda.hasInput,
      `${dove}: promette la parola «conferma» per un cambio incollato, la domanda chiede solo un OK`).toBe(false);
  }
});
