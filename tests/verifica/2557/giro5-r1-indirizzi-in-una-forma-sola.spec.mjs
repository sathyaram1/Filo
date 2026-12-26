// #2557, giro 5: le voci che copiano un indirizzo mettono negli appunti anche il collegamento, come le altre «copia».

import http from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { htmlNegliAppunti } from '../../helpers/cronologiaAppunti.mjs';
import { barraPage, comandaBarra, pannelloFermo } from '../../helpers/barra.mjs';

const testo = (app) => app.evaluate(({ clipboard }) => clipboard.readText());

test('r1 «Copia link» di uno scaricamento porta anche il collegamento', async ({ app, shell, openTab, testServer }) => {
  void shell;
  const server = http.createServer((_q, r) => { r.writeHead(200, { 'content-type': 'application/pdf', 'content-disposition': 'attachment; filename="report.pdf"' }); r.end('%PDF-1.4 prova'); });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${server.address().port}/report.pdf`;
  try {
    const page = await testServer.openReady(openTab, `<!doctype html><body><a id="giu" href="${url}">scarica</a></body>`);
    await page.locator('#giu').click();
    const dl = await openTab('filo://downloads/downloads.html');
    const riga = dl.locator('.dl-item', { has: dl.locator('.dl-name', { hasText: 'report.pdf' }) });
    await expect(riga).toBeVisible({ timeout: 15_000 });
    await riga.click({ button: 'right' });
    await menuDi(dl).voce('Copia link').click();
    await expect.poll(() => testo(app)).toBe(url);
    expect(await htmlNegliAppunti(app)).toContain(`<a href="${url}"`);
  } finally {
    server.closeAllConnections?.();
    await new Promise((ok) => server.close(ok));
  }
});

test('r1 «Copia link» del QR code porta anche il collegamento', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><title>La mia pagina</title><body><p>testo</p></body>');
  const barra = await barraPage(app);
  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  await barra.locator('#nav .ico[data-id="qrCode"]:not(.riserva)').click();
  await page.locator('.sn-qr-overlay button', { hasText: 'Copia link' }).click();
  await expect.poll(() => testo(app)).toBe(page.url());
  expect(await htmlNegliAppunti(app)).toContain(`<a href="${page.url()}"`);
});
