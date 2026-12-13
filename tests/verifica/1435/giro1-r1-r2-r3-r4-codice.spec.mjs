// Verifica #1435 giro 1: l'Editor che apre i file di codice del computer.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const leggi = (p) => readFileSync(p, 'utf8');

async function apri(app, openTab, percorso) {
  await app.evaluate(({ dialog }, pp) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: pp }); }, [percorso]);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.click('#docSwitch');
  await page.click('#docApriFile');
  await page.waitForURL(/codice\.html\?f=/);
  await page.waitForSelector('.cd-testo');
  return page;
}

test('r1 a capo misti: una battuta in fondo non cambia le altre righe del file', async ({ app, openTab }) => {
  const dir = cartellaTemporanea('filo-ver-');
  const file = join(dir, 'misto.js');
  const prima = 'let a = 1;\r\nlet b = 2;\nlet c = 3;\nlet d = 4;\n';
  writeFileSync(file, prima);
  const page = await apri(app, openTab, file);
  await page.locator('.cd-testo').focus();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('x');
  await expect.poll(() => leggi(file), { timeout: 5000 }).toBe(`${prima}x`);
});

test('r1 a capo solitario: il file cambiato fuori da Filo si ricarica', async ({ app, openTab }) => {
  const dir = cartellaTemporanea('filo-ver-');
  const file = join(dir, 'cr.js');
  writeFileSync(file, 'let a = 1;\rlet b = 2;\n');
  const page = await apri(app, openTab, file);
  writeFileSync(file, 'let z = 9;\n');
  await page.evaluate(() => window.__filoCodice.guardaDisco());
  await expect(page.locator('.cd-testo')).toHaveValue('let z = 9;\n');
});

test('r2 scheda chiusa subito dopo aver scritto: il file su disco ha la modifica', async ({ app, openTab }) => {
  const dir = cartellaTemporanea('filo-ver-');
  const file = join(dir, 'chiudi.js');
  writeFileSync(file, 'let a = 1;\n');
  const page = await apri(app, openTab, file);
  const url = page.url();
  await page.locator('.cd-testo').focus();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('fine();');
  await app.evaluate(({ BrowserWindow }, u) => {
    for (const w of BrowserWindow.getAllWindows()) {
      const tm = w._filoTabs;
      for (const t of tm ? tm.tabs.filter((x) => x.url === u) : []) tm.closeTab(t.id);
    }
  }, url);
  await expect.poll(() => leggi(file), { timeout: 5000 }).toBe('let a = 1;\nfine();');
});

test('r3 file di 4 MB: una battuta arriva in meno di un decimo di secondo', async ({ app, openTab }) => {
  const dir = cartellaTemporanea('filo-ver-');
  const file = join(dir, 'grande.js');
  const riga = 'function f(a, b) { return "testo" + a * b; } // commento\n';
  writeFileSync(file, riga.repeat(Math.ceil(4e6 / riga.length)));
  const page = await apri(app, openTab, file);
  await page.locator('.cd-testo').focus();
  const ms = await page.evaluate(async () => {
    const ta = document.querySelector('.cd-testo');
    ta.setSelectionRange(0, 0);
    const t = performance.now();
    for (let i = 0; i < 10; i++) {
      ta.setRangeText('x', ta.selectionStart, ta.selectionEnd, 'end');
      ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'x' }));
    }
    return (performance.now() - t) / 10;
  });
  console.log(`[misura] una battuta su 4 MB: ${ms.toFixed(1)} ms`);
  expect(ms).toBeLessThan(100);
});

test('r4 l\'Aiuto che ha letto solo l\'inizio del file non lo può riscrivere intero', async ({ app, openTab }) => {
  const dir = cartellaTemporanea('filo-ver-');
  const file = join(dir, 'lungo.js');
  const riga = 'export const valore = "abcdefghijklmnopqrstuvwxyz0123456789";\n';
  const testo = riga.repeat(Math.ceil(400000 / riga.length));
  writeFileSync(file, testo);
  const page = await apri(app, openTab, file);
  const letto = await page.evaluate(() => window.SN_AIUTO_APP.documento());
  expect(letto.tagliato).toBe(true);
  const toccati = await page.evaluate((id) => window.SN_AIUTO_APP.applica([{ op: 'riscrivi', target: 'all', testo: '// solo l\'inizio\n' }], id), letto.id);
  await page.waitForTimeout(1500);
  expect(leggi(file) === testo, 'il file su disco è stato accorciato').toBe(true);
  expect(toccati).toBe(0);
});
