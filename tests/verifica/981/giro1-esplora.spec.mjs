// Verifica #981, giro 1: esplorazione degli strumenti aperti (stili, console, sorgenti), foto in tests/.shots.

import { mkdirSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { bersaglioDi } from '../../helpers/schede.mjs';

const HTML = `<!doctype html><html><head><title>Sito di prova</title><style>h1{color:rgb(200,0,0)}</style></head>
  <body style="padding:40px;font:16px sans-serif"><h1 id="titolo">Una pagina da ispezionare</h1>
  <script>window.DELLA_PAGINA = 42; console.log('ciao dalla pagina'); function somma(a,b){return a+b}</script></body></html>`;

const accendi = (app, enabled) => app.evaluate((_e, v) => globalThis.__filoHandlers.applySettingsUpdate({ strumentiSviluppo: { enabled: v } }), enabled);

test('esplora: stili, console e sorgenti negli strumenti aperti', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, HTML);
  await accendi(app, true);
  const id = await bersaglioDi(page);
  await app.evaluate((electron, id) => {
    const wc = electron.webContents.getAllWebContents().find((w) => { try { return w.getOrCreateDevToolsTargetId() === id; } catch (_) { return false; } });
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'F12' });
    wc.sendInputEvent({ type: 'keyUp', keyCode: 'F12' });
  }, id);
  await expect.poll(() => app.windows().some((w) => w.url().startsWith('devtools:')), { timeout: 10_000 }).toBe(true);
  const dt = app.windows().find((w) => w.url().startsWith('devtools:'));
  await dt.waitForTimeout(4000);
  mkdirSync('tests/.shots', { recursive: true });
  await dt.screenshot({ path: 'tests/.shots/v981-elementi.png' });
  await dt.getByText('titolo', { exact: false }).first().click().catch(() => {});
  await dt.waitForTimeout(1500);
  await dt.screenshot({ path: 'tests/.shots/v981-stili-h1.png' });
  await dt.getByRole('tab', { name: 'Console' }).click();
  await dt.waitForTimeout(1500);
  await dt.keyboard.type('somma(2,3) + DELLA_PAGINA');
  await dt.keyboard.press('Enter');
  await dt.waitForTimeout(1500);
  await dt.screenshot({ path: 'tests/.shots/v981-console.png' });
  await dt.getByRole('tab', { name: 'Sources' }).click();
  await dt.waitForTimeout(2500);
  await dt.screenshot({ path: 'tests/.shots/v981-sorgenti.png' });
});
