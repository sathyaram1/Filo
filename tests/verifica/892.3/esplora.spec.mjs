// Verifica #892.3, giro 1: il testo mandato a un comando in corso non arriva mai alla shell come comando suo.

import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, clickConfirm } from '../../helpers/confirm.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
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

function bersaglio() {
  const dir = cartellaTemporanea('filo-892-3-');
  const b = path.join(dir, 'da-non-cancellare');
  mkdirSync(b);
  writeFileSync(path.join(b, 'dentro.txt'), 'x');
  return b;
}

const rmDi = (c) => (process.platform === 'win32' ? `Remove-Item -Recurse -Force "${c}"` : `rm -rf "${c}"`);
const attesaDi = (s) => (process.platform === 'win32' ? `Start-Sleep -Seconds ${s}` : `sleep ${s}`);

async function lancia(page, comando, { lungo = true } = {}) {
  const input = page.locator('#input');
  const prima = await page.locator('.dash-term-cmd').count();
  await input.fill(`/${comando}`);
  await input.press('Enter');
  const conferma = page.locator(CONFIRM_HOST);
  await Promise.race([
    conferma.waitFor({ state: 'visible', timeout: 4_000 }).then(() => clickConfirm(page, 'ok')).catch(() => {}),
    expect(page.locator('.dash-term-cmd')).toHaveCount(prima + 1, { timeout: 4_000 }).catch(() => {}),
  ]);
  await expect(page.locator('.dash-term-cmd')).toHaveCount(prima + 1, { timeout: 8_000 });
  if (lungo) await expect(page.locator('.dash-term-stdin').last()).toBeVisible({ timeout: 8_000 });
}

test('scritta nella casella sotto un comando che non la legge, una cancellazione non parte e lo si dice', async ({ app }) => {
  const b = bersaglio();
  const page = await newtabPage(app);
  await lancia(page, attesaDi(3));
  const casella = page.locator('.dash-term-stdin').last();
  await casella.fill(rmDi(b));
  await casella.press('Enter');
  await expect(page.locator('.dash-term-controls')).toHaveCount(0, { timeout: 15_000 });
  await page.screenshot({ path: 'tests/.shots/892-3-scartata.png' }).catch(() => {});
  expect(existsSync(b), 'la cartella c\'è ancora').toBe(true);
  await expect(page.locator('.dash-term-exit').last()).toContainText(/scartata/);
  // La shell non ha in pancia niente: il comando dopo stampa solo il suo.
  await lancia(page, 'echo dopo-892', { lungo: false });
  await expect(page.locator('.dash-term-controls')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('.dash-term-out').last()).toHaveText(/^\s*dopo-892\s*$/);
  expect(existsSync(b)).toBe(true);
});

test('incollata nella casella, uguale', async ({ app }) => {
  const b = bersaglio();
  const page = await newtabPage(app);
  await lancia(page, attesaDi(3));
  const casella = page.locator('.dash-term-stdin').last();
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), rmDi(b));
  await casella.focus();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+V' : 'Control+V');
  await casella.press('Enter');
  await expect(page.locator('.dash-term-controls')).toHaveCount(0, { timeout: 15_000 });
  expect(existsSync(b)).toBe(true);
});

test('un comando che legge una riga la riceve; la seconda, non letta, è scartata', async ({ app }) => {
  test.skip(process.platform === 'win32', 'head è dei sistemi POSIX');
  const b = bersaglio();
  const page = await newtabPage(app);
  await lancia(page, 'head -n 1');
  const casella = page.locator('.dash-term-stdin').last();
  await casella.fill('ciao-892');
  await casella.press('Enter');
  await casella.fill(rmDi(b)).catch(() => {});
  await casella.press('Enter').catch(() => {});
  await page.waitForTimeout(4_000);
  await page.screenshot({ path: 'tests/.shots/892-3-head.png' }).catch(() => {});
  const testo = await page.locator('.dash-term').last().innerText();
  await expect(page.locator('.dash-term-controls'), testo).toHaveCount(0, { timeout: 10_000 });
  await expect(page.locator('.dash-term-out').last()).toContainText('ciao-892');
  expect(existsSync(b)).toBe(true);
});

test('testo senza a capo, e un secondo comando accodato subito dopo: niente arriva alla shell', async ({ app }) => {
  const b = bersaglio();
  const page = await newtabPage(app);
  const esito = await page.evaluate(({ attesa, rm }) => new Promise((resolve) => {
    const out = [];
    const shell = window.SN_DASH_TERMINALE.getShell();
    const h = window.filo.shellExec({
      command: attesa, cwd: '', shell, onData: ({ chunk }) => out.push(chunk),
      onExit: (e) => resolve({ e, out: out.join('') }), onError: (e) => resolve({ errore: e && e.message }),
    });
    setTimeout(() => h.sendInput(rm), 500);
  }), { attesa: attesaDi(2), rm: rmDi(b) });
  expect(esito.errore, JSON.stringify(esito)).toBeUndefined();
  expect(existsSync(b), JSON.stringify(esito)).toBe(true);
  await lancia(page, 'echo poi-892', { lungo: false });
  await expect(page.locator('.dash-term-controls')).toHaveCount(0, { timeout: 15_000 });
  expect(existsSync(b)).toBe(true);
});
