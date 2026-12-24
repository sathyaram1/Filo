// Esplorazione del giro 1: una pagina web col pacchetto snello, sul ramo e su main (errori, menu, link sospetto, stili).
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RADICE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const LATO = existsSync(join(RADICE, 'src/preload/codice-compilato.js')) ? 'ramo' : 'main';
const FUORI = `/tmp/verifica-3183/${LATO}`;
mkdirSync(FUORI, { recursive: true });

test('una pagina web: errori del preload, menu su un link, frasi accentate', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const url = testServer.html('<!doctype html><meta charset="utf-8"><title>Prova è così</title><body style="font:16px sans-serif"><p id="t">Perché la città è così bella? <a id="l" href="https://xn--pypal-4ve.com/login">entra</a></p><textarea id="a" rows="4" cols="50"></textarea><iframe srcdoc="<p id=q>riquadro è</p><textarea></textarea>"></iframe></body>');
  const errori = [];
  await app.evaluate(({ app: a }) => {
    globalThis.__righe = [];
    a.on('web-contents-created', (_e, wc) => wc.on('console-message', (ev) => { globalThis.__righe.push([ev.level, String(ev.message).slice(0, 300), String(ev.sourceId).slice(-60), ev.lineNumber]); }));
  });
  const page = await openTab(url);
  page.on('pageerror', (e) => errori.push(e.message));
  await page.waitForTimeout(2500);
  await page.locator('#l').click({ button: 'right' });
  await page.waitForTimeout(2500);
  const viste = [];
  for (const w of app.windows()) {
    try { viste.push([w.url().slice(0, 80), await w.evaluate(() => document.body?.innerText.slice(0, 1500))]); } catch (_) {}
  }
  await page.keyboard.press('Escape');
  await page.locator('#a').click();
  await page.keyboard.type('Oggi perchè è bello, un pò di caffé. ');
  await page.waitForTimeout(1500);
  const righe = await app.evaluate(() => globalThis.__righe);
  const mem = await app.evaluate(({ app: a, webContents }) => {
    const pid = webContents.getAllWebContents().filter((w) => /127\.0\.0\.1/.test(w.getURL())).map((w) => w.getOSProcessId());
    return a.getAppMetrics().filter((m) => pid.includes(m.pid)).map((m) => m.memory.workingSetSize);
  });
  writeFileSync(join(FUORI, 'siti.json'), JSON.stringify({ errori, righe, viste, mem }, null, 1));
  expect(righe.filter((r) => /impacchettato|marchi non caricato|SyntaxError|MODULE_NOT/.test(r[1]))).toEqual([]);
});
