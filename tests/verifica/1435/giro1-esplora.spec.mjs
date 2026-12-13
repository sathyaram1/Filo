// Verifica #1435 giro 1: prove dell'Editor che apre i file di codice.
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

test('a capo misti: una battuta in fondo non cambia le altre righe del file', async ({ app, openTab }) => {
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

test('a capo solitario (\\r): il file cambiato fuori si ricarica', async ({ app, openTab }) => {
  const dir = cartellaTemporanea('filo-ver-');
  const file = join(dir, 'cr.js');
  writeFileSync(file, 'let a = 1;\rlet b = 2;\n');
  const page = await apri(app, openTab, file);
  writeFileSync(file, 'let z = 9;\n');
  await page.evaluate(() => window.__filoCodice.guardaDisco());
  await expect(page.locator('.cd-testo')).toHaveValue('let z = 9;\n');
});

test('scheda chiusa subito dopo aver scritto: il file su disco ha la modifica', async ({ app, openTab }) => {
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

test('file grande (circa 4 MB): si apre e una battuta arriva in fretta', async ({ app, openTab }) => {
  const dir = cartellaTemporanea('filo-ver-');
  const file = join(dir, 'grande.js');
  const riga = 'function f(a, b) { return "testo" + a * b; } // commento\n';
  writeFileSync(file, riga.repeat(Math.ceil(4e6 / riga.length)));
  const t0 = Date.now();
  const page = await apri(app, openTab, file);
  console.log(`[misura] apertura 4 MB: ${Date.now() - t0} ms`);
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

test('emoji, HTML e testo lungo: lo strato colorato e il file restano fedeli', async ({ app, openTab }) => {
  const dir = cartellaTemporanea('filo-ver-');
  const file = join(dir, 'strano.js');
  const testo = 'const s = "<img src=x onerror=alert(1)>";\n// 😀👍🏽 ciao\nconst t = `${"a".repeat(3)}`;\n';
  writeFileSync(file, testo);
  const page = await apri(app, openTab, file);
  await expect(page.locator('.cd-colori img')).toHaveCount(0);
  await expect(page.locator('.cd-colori')).toContainText('<img src=x onerror=alert(1)>');
  await page.locator('.cd-testo').focus();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('// 🎉 fine');
  await expect.poll(() => leggi(file), { timeout: 5000 }).toBe(`${testo}// 🎉 fine`);
  await page.keyboard.press('Control+z');
  await expect.poll(() => leggi(file), { timeout: 5000 }).toBe(testo);
  await page.screenshot({ path: 'tests/.shots/ver1435-strano.png' }).catch(() => {});
});

test('file vuoto: si apre, si scrive e si salva', async ({ app, openTab }) => {
  const dir = cartellaTemporanea('filo-ver-');
  const file = join(dir, 'vuoto.py');
  writeFileSync(file, '');
  const page = await apri(app, openTab, file);
  await page.locator('.cd-testo').focus();
  await page.keyboard.type('print(1)');
  await expect.poll(() => leggi(file), { timeout: 5000 }).toBe('print(1)');
});

test('riconosciuto dal contenuto: uno script senza estensione con #! si colora', async ({ app, openTab }) => {
  const dir = cartellaTemporanea('filo-ver-');
  const file = join(dir, 'avvia');
  writeFileSync(file, '#!/usr/bin/env python3\ndef f():\n    return 1\n');
  const page = await apri(app, openTab, file);
  await expect(page.locator('.cd-colori .tk-k').first()).toHaveText('def');
});

test('l\'Aiuto che ha letto solo l\'inizio del file non lo può riscrivere intero', async ({ app, openTab }) => {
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
  expect(leggi(file)).toBe(testo);
  expect(toccati).toBe(0);
});

test('aprire due volte lo stesso file non crea due schede che si sovrascrivono', async ({ app, openTab }) => {
  const dir = cartellaTemporanea('filo-ver-');
  const file = join(dir, 'doppio.js');
  writeFileSync(file, 'let a = 1;\n');
  await apri(app, openTab, file);
  await apri(app, openTab, file);
  const n = await app.evaluate(({ BrowserWindow }) => {
    let c = 0;
    for (const w of BrowserWindow.getAllWindows()) for (const t of (w._filoTabs ? w._filoTabs.tabs : [])) if (/codice\.html\?f=/.test(t.url || '')) c++;
    return c;
  });
  expect(n).toBe(1);
});
