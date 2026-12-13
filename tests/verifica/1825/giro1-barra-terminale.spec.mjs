// Verifica #1825 giro 1: file veri (percorso dato dal sistema, non dalla prova) lasciati sulla barra in modalità
// terminale, e il colore di un comando giusto mentre il controllo «esiste?» tarda, coi passi dell'utente.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

async function home(app) {
  let win = null;
  await expect.poll(() => {
    win = app.windows().find((w) => w.url().startsWith('filo://newtab')) || null;
    return Boolean(win);
  }, { timeout: 10_000 }).toBe(true);
  await win.waitForLoadState('domcontentloaded');
  await expect(win.locator('#input')).toBeVisible({ timeout: 8_000 });
  await win.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { terminal: { enabled: true } } }));
  await expect.poll(() => win.evaluate(() => window.SN_DASH_TERMINALE?.isEnabled?.() === true), { timeout: 8_000 }).toBe(true);
  return win;
}

// File col loro percorso vero: passano da un campo file (come li sceglierebbe il sistema), poi si lasciano sulla barra.
async function lasciaFileVeri(page, percorsi) {
  await page.evaluate(() => {
    let f = document.getElementById('verifica-1825-file');
    if (!f) {
      f = document.createElement('input');
      f.type = 'file';
      f.multiple = true;
      f.id = 'verifica-1825-file';
      f.style.display = 'none';
      document.body.appendChild(f);
    }
  });
  await page.setInputFiles('#verifica-1825-file', percorsi);
  await page.evaluate(() => {
    const dt = new DataTransfer();
    for (const file of document.getElementById('verifica-1825-file').files) dt.items.add(file);
    const form = document.getElementById('inputForm');
    form.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
    form.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
}

function cartelle() {
  const dir = cartellaTemporanea('filo-ver1825-');
  const cartella = path.join(dir, 'Nome Cognome');
  mkdirSync(cartella);
  const a = path.join(cartella, 'primo file.txt');
  const b = path.join(cartella, 'secondo file.txt');
  writeFileSync(a, 'contenuto-del-primo-1825\n');
  writeFileSync(b, 'contenuto-del-secondo-1825\n');
  return { a, b };
}

test('un file vero lasciato su «/cat » scrive il percorso fra virgolette, nessun allegato, e Invio lo legge', async ({ app }) => {
  const { a, b } = cartelle();
  const page = await home(app);
  const input = page.locator('#input');
  await input.click();
  await page.keyboard.type('/cat ');
  await lasciaFileVeri(page, [a]);
  await expect(input).toHaveValue(`/cat "${a}"`, { timeout: 8_000 });
  await expect(page.locator('.dash-file-chip')).toHaveCount(0);
  await input.press('Enter');
  await page.waitForTimeout(4000);
  console.log('DEBUG', JSON.stringify({ val: await input.inputValue(), wins: app.windows().map((w) => w.url()), body: await page.evaluate(() => document.body.dataset.state), bolle: await page.evaluate(() => document.getElementById('bubbles')?.innerText?.slice(0, 500)) }));
  await expect(page.locator('.dash-term-out').last()).toContainText('contenuto-del-primo-1825', { timeout: 15_000 });
  await expect(page.locator('.dash-file-chip')).toHaveCount(0);

  await input.click();
  await page.keyboard.type('/cat ');
  await lasciaFileVeri(page, [a, b]);
  await expect(input).toHaveValue(`/cat "${a}" "${b}"`, { timeout: 8_000 });
  await expect(page.locator('.dash-file-chip')).toHaveCount(0);
  await input.press('Enter');
  await expect(page.locator('.dash-term-out').last()).toContainText('contenuto-del-secondo-1825', { timeout: 15_000 });
});

test('ESPLORA cat scritto a mano', async ({ app }) => {
  const { a } = cartelle();
  const page = await home(app);
  const input = page.locator('#input');
  await input.click();
  await page.keyboard.type(`/cat "${a}"`);
  await input.press('Enter');
  await page.waitForTimeout(4000);
  console.log('DEBUG-MANO', JSON.stringify({ val: await input.inputValue(), body: await page.evaluate(() => document.body.dataset.state), bolle: await page.evaluate(() => document.getElementById('bubbles')?.innerText?.slice(0, 500)) }));
  await input.click();
  await page.keyboard.type('/ls ');
  await lasciaFileVeri(page, [a]);
  await expect(input).toHaveValue(`/ls "${a}"`, { timeout: 8_000 });
  await input.press('Enter');
  await page.waitForTimeout(4000);
  console.log('DEBUG-LS', JSON.stringify({ val: await input.inputValue(), body: await page.evaluate(() => document.body.dataset.state), bolle: await page.evaluate(() => document.getElementById('bubbles')?.innerText?.slice(0, 800)) }));
});

test('a terminale spento lo stesso file vero resta un allegato', async ({ app }) => {
  const { a } = cartelle();
  const page = await home(app);
  await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { terminal: { enabled: false } } }));
  await expect.poll(() => page.evaluate(() => window.SN_DASH_TERMINALE.isEnabled()), { timeout: 8_000 }).toBe(false);
  const input = page.locator('#input');
  await input.click();
  await page.keyboard.type('/cat ');
  await lasciaFileVeri(page, [a]);
  await expect(page.locator('.dash-file-chip')).toHaveCount(1, { timeout: 8_000 });
  await expect(input).toHaveValue('/cat ');
});

test('scritto a tastiera: un comando giusto dopo uno rosso lascia il rosso entro un secondo e mezzo, poi prende il suo colore', async ({ app }) => {
  const page = await home(app);
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('shell:which');
    ipcMain.handle('shell:which', async (_e, { command } = {}) => {
      if (command === 'sbagliato1825') return { ok: true, exists: false };
      await new Promise((r) => setTimeout(r, 3_500));
      return { ok: true, exists: true };
    });
  });
  const input = page.locator('#input');
  await input.click();
  await page.keyboard.type('/sbagliato1825');
  await expect(input).toHaveClass(/is-cmd-unknown/, { timeout: 8_000 });

  await page.keyboard.press('ControlOrMeta+A');
  const t0 = Date.now();
  await page.keyboard.type('/giusto1825');
  await expect(input).not.toHaveClass(/is-cmd-unknown/, { timeout: 1_500 });
  const ms = Date.now() - t0;
  expect(ms).toBeLessThan(1_600);
  await expect(input).toHaveClass(/is-cmd-attesa/);
  await expect(input).toHaveClass(/is-cmd-shell/, { timeout: 6_000 });

  // Incollato al posto del rosso: stessa cosa.
  await input.fill('/sbagliato1825');
  await expect(input).toHaveClass(/is-cmd-unknown/, { timeout: 8_000 });
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.insertText('/incollato1825 -la');
  await expect(input).not.toHaveClass(/is-cmd-unknown/, { timeout: 1_500 });
  await expect(input).toHaveClass(/is-cmd-attesa/);
  await expect(input).toHaveClass(/is-cmd-shell/, { timeout: 6_000 });
});
