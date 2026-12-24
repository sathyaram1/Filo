// #2557 giro 2 — celle copiate da un foglio di calcolo (testo, tabella e una foto di sé) e incollate nella chat della
// home: arriva il testo, con Ctrl+V come con «Incolla». La prova è scritta sul testo che l'utente vuole mandare.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const TESTO = 'Pane\t3\nLatte\t2';
const HTML = '<table><tr><td>Pane</td><td>3</td></tr><tr><td>Latte</td><td>2</td></tr></table>';

const celle = (app) => app.evaluate(async ({ nativeImage, clipboard, ClipboardItem }, d) => {
  const b = Buffer.alloc(120 * 40 * 4, 200);
  const png = nativeImage.createFromBitmap(b, { width: 120, height: 40 }).toPNG();
  await clipboard.write([new ClipboardItem({
    'text/plain': new Blob([d.t], { type: 'text/plain' }), 'text/html': new Blob([d.h], { type: 'text/html' }), 'image/png': new Blob([png], { type: 'image/png' }),
  })]);
}, { t: TESTO, h: HTML });

async function home(app, openTab) {
  await app.evaluate(() => globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] }));
  const pagina = await openTab('filo://newtab/');
  await expect(pagina.locator('#input')).toBeEditable({ timeout: 15_000 });
  await celle(app);
  return pagina;
}

test('r1 Ctrl+V: le celle arrivano come testo', async ({ app, openTab }) => {
  const pagina = await home(app, openTab);
  await pagina.locator('#input').click();
  await app.evaluate(({ webContents }, u) => webContents.getAllWebContents().find((w) => w.getURL() === u).paste(), pagina.url());
  await expect(pagina.locator('#input')).toHaveValue(/Pane\s+3\s+Latte\s+2/, { timeout: 5_000 });
});

test('«Incolla» del tasto destro: le celle arrivano come testo', async ({ app, openTab }) => {
  const pagina = await home(app, openTab);
  await pagina.locator('#input').click({ button: 'right' });
  await menuDi(pagina).incolla.click();
  await expect(pagina.locator('#input')).toHaveValue(/Pane\s+3\s+Latte\s+2/, { timeout: 5_000 });
});
