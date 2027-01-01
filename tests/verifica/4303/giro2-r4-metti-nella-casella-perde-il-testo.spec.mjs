// #4303 giro 2, rilievo 4: «Metti nella casella» non fa sparire ciò che si è scritto: o entra in una casella, o resta nella barra.
import { test, expect } from '../../fixtures/electron.mjs';
import { batti, tastieraAllaPagina } from '../../helpers/barraIndirizzo.mjs';

const CASI = [
  ['l’ultima casella usata non c’è più', '<input id="prima"><input id="altra">', async (page) => { await page.locator('#prima').click(); await page.evaluate(() => document.getElementById('prima').remove()); }],
  ['l’ultimo campo cliccato è una data', '<input id="nome"><input id="data" type="date">', async (page) => { await page.locator('#data').click(); }],
];
for (const [nome, dentro, gesto] of CASI) {
  test(`r4 ${nome}`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, `<!doctype html><title>Modulo</title><body style="padding:40px">${dentro}</body>`);
    await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto._vista(); });
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto.pronta)).toBe(true);
    await tastieraAllaPagina(app);
    await batti(app, [...'rssmra80a01']);
    const chat = app.windows().find((p) => p.url().includes('accanto=1'));
    await expect(chat.locator('#input')).toHaveValue('rssmra80a01');
    await gesto(page);
    await page.waitForTimeout(600);
    const metti = chat.getByText('Metti nella casella');
    if (!await metti.isVisible()) return; // Non offrirla è una cura buona.
    await metti.click();
    await page.waitForTimeout(600);
    const nellaPagina = await page.evaluate(() => [...document.querySelectorAll('input')].some((i) => i.value === 'rssmra80a01'));
    expect(nellaPagina || await chat.locator('#input').inputValue() === 'rssmra80a01', 'il testo è in una casella o ancora nella barra').toBe(true);
  });
}
