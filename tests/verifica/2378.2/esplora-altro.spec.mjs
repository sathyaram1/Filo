// Esplorazione: editor in un riquadro incorporato (stesso sito e altro sito), prima e dopo il clic dentro.
import { test, expect } from '../../fixtures/electron.mjs';

const T = (app, f) => app.evaluate(async (_e, f) => {
  const rq = process.mainModule.require;
  const S = rq(rq('node:path').join(process.cwd(), 'src/main/services/testoDeiCampi.js'));
  return S[f]();
}, f);
const html = (dentro) => `<!doctype html><html><body style="padding:24px">${dentro}</body></html>`;
const ED = '<div id="box" contenteditable="true" role="textbox" aria-label="Scrivi un messaggio" style="width:420px;min-height:60px;border:1px solid #999"></div>';
const TA = '<textarea id="box" aria-label="Scrivi un messaggio" style="width:420px;height:60px"></textarea>';
async function ricarica(page) { await page.reload(); await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1'); }

for (const [nome, corpo] of [['editor', ED], ['casella', TA]]) for (const altro of [false, true]) {
  test(`${nome} in un riquadro ${altro ? 'di un altro sito' : 'dello stesso sito'}`, async ({ app, openTab, testServer }) => {
    const dentro = testServer.html(html(corpo));
    const page = await testServer.openReady(openTab, html(`<p>Pagina</p><iframe id="f" src="${altro ? dentro.replace('127.0.0.1', 'localhost') : dentro}" style="width:600px;height:200px"></iframe>`));
    const box = page.frameLocator('#f').locator('#box');
    const testo = () => box.evaluate((el) => (el.value ?? el.innerText).trim());
    await box.click();
    await page.keyboard.type('commento nel riquadro');
    await page.waitForTimeout(3000);
    expect((await T(app, 'stato')).campi).toBe(1);
    await ricarica(page);
    await page.waitForTimeout(8000);
    const primaDelClic = await testo();
    await box.click();
    await page.waitForTimeout(4000);
    expect({ primaDelClic, dopo: await testo() }).toEqual({ primaDelClic: 'commento nel riquadro', dopo: 'commento nel riquadro' });
  });
}
