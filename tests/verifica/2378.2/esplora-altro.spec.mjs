// Esplorazione: testo lungo, elenco delle Preferenze, spegnimento.
import { test, expect } from '../../fixtures/electron.mjs';

const T = (app, f) => app.evaluate(async (_e, f) => {
  const rq = process.mainModule.require;
  const S = rq(rq('node:path').join(process.cwd(), 'src/main/services/testoDeiCampi.js'));
  return S[f]();
}, f);
const HTML = '<!doctype html><html><body style="padding:24px"><div id="box" contenteditable="true" role="textbox" aria-label="Scrivi un messaggio" style="width:420px;min-height:60px;border:1px solid #999"></div></body></html>';
const testo = (page) => page.evaluate(() => document.getElementById('box').innerText.replace(/\n+/g, '\n').trim());
async function ricarica(page) { await page.reload(); await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1'); }

test('testo lungo: torna intero e la pagina non si blocca', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, HTML);
  const righe = Array.from({ length: 1000 }, (_, i) => `riga ${i} con qualche parola in più per fare volume`);
  await page.locator('#box').click();
  await page.evaluate((t) => { document.execCommand('insertText', false, t); }, righe.join('\n'));
  await page.keyboard.type('.');
  await page.waitForTimeout(3000);
  const e = await T(app, 'elenco');
  expect(e.testi[0].valore.length).toBe(righe.join('\n').length + 1);
  await page.evaluate(() => { window.__max = 0; });
  await ricarica(page);
  await page.evaluate(() => { window.__max = 0; let p = performance.now(); setInterval(() => { const n = performance.now(); window.__max = Math.max(window.__max, n - p); p = n; }, 20); });
  await expect.poll(async () => (await testo(page)).length, { timeout: 20000 }).toBe(righe.join('\n').length + 1);
  console.log('BLOCCO MASSIMO', await page.evaluate(() => window.__max));
});

test('spento dalle Preferenze durante l\'attesa: non scrive', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, HTML);
  await page.locator('#box').click();
  await page.keyboard.type('da togliere');
  await page.waitForTimeout(2000);
  expect((await T(app, 'stato')).campi).toBe(1);
  await ricarica(page);
  await T(app, 'cancellaTutto');
  await page.waitForTimeout(4500);
  console.log('DOPO CANCELLA', JSON.stringify(await testo(page)));
});

test('commento in un riquadro di un altro sito e editor col testo segnaposto vero', async ({ app, openTab, testServer }) => {
  const dentro = testServer.html(HTML);
  const page = await testServer.openReady(openTab, `<!doctype html><html><body><p>Pagina</p><iframe id="f" src="${dentro.replace('127.0.0.1', 'localhost')}" style="width:600px;height:200px"></iframe></body></html>`);
  const box = page.frameLocator('#f').locator('#box');
  await box.click();
  await page.keyboard.type('commento nel riquadro');
  await page.waitForTimeout(3000);
  expect((await T(app, 'stato')).campi).toBe(1);
  await ricarica(page);
  await expect.poll(() => box.innerText(), { timeout: 10000 }).toBe('commento nel riquadro');
});
