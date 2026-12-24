// #2557 — un'immagine copiata da una pagina porta negli appunti anche il suo indirizzo come testo. Incollata nella casella
// della segnalazione si allega e basta; una tabella copiata, che porta una foto di sé, lascia anche le sue celle.

import { test, expect } from './fixtures/electron.mjs';

const incolla = async (app, page, forme) => {
  await app.evaluate(async ({ nativeImage, clipboard, ClipboardItem, webContents }, d) => {
    const b = Buffer.alloc(120 * 80 * 4);
    for (let i = 0; i < b.length; i++) b[i] = i % 4 === 3 ? 255 : (i * 3) & 255;
    const png = nativeImage.createFromBitmap(b, { width: 120, height: 80 }).toPNG();
    await clipboard.write([new ClipboardItem({
      'text/plain': new Blob([d.testo], { type: 'text/plain' }),
      'text/html': new Blob([d.html], { type: 'text/html' }),
      'image/png': new Blob([png], { type: 'image/png' }),
    })]);
    // Un incolla nello stesso istante della copia arriva a volte vuoto dal sistema: chi usa Filo non ci riesce.
    await new Promise((r) => setTimeout(r, 300));
    webContents.getAllWebContents().find((w) => w.getURL() === d.url).paste();
  }, { ...forme, url: page.url() });
};

test('l\'immagine copiata si allega alla segnalazione e il suo indirizzo non finisce nel testo; di una tabella resta anche il testo', async ({ app, openTab }) => {
  const page = await openTab('filo://security/');
  await page.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1');
  await page.evaluate(() => window.SN_FEEDBACK_UI.open());
  const casella = page.locator('.sn-fb-text');
  await casella.click();
  await casella.pressSequentially('guarda qui: ');

  const foto = 'https://esempio.test/gatto.png';
  await incolla(app, page, { testo: foto, html: `<img src="${foto}" alt="un gatto">` });
  await expect(page.locator('.sn-fb-thumb')).toHaveCount(1);
  await expect(casella).toHaveValue('guarda qui: ');

  await casella.click();
  await incolla(app, page, { testo: 'mele\t3', html: '<table><tr><td>mele</td><td>3</td></tr></table>' });
  await expect(page.locator('.sn-fb-thumb')).toHaveCount(2);
  await expect(casella).toHaveValue('guarda qui: mele\t3');
});
