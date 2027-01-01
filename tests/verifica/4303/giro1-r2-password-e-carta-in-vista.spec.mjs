// #4303 giro 1, rilievo 2: dove si vede un campo per password o carta la barra non si apre, comunque il sito l'abbia costruito.
import { test, expect } from '../../fixtures/electron.mjs';
import { batti, tastieraAllaPagina } from '../../helpers/barraIndirizzo.mjs';

const ACCESSO = '<form><input name="user"><input type="password" name="p"></form>';
const CARTA = '<label>Numero carta <input name="cardnumber" inputmode="numeric"></label><label>CVV <input name="cvv" inputmode="numeric"></label>';
const pagina = (dentro) => `<!doctype html><title>Accedi</title><body><h1>Area clienti</h1>${dentro}</body>`;
const ombra = (dentro) => `<div id="h"></div><script>document.getElementById('h').attachShadow({ mode: 'open' }).innerHTML = '${dentro}';</script>`;
const riquadro = (testServer, dentro) => `<iframe src="${testServer.html(pagina(dentro)).replace('127.0.0.1', 'localhost')}" style="width:600px;height:200px"></iframe>`;

const CASI = [
  ['nella pagina', () => ACCESSO],
  ['in un riquadro di un altro sito', (s) => riquadro(s, ACCESSO)],
  ['carta in un riquadro di un altro sito', (s) => riquadro(s, '<input name="cardnumber" autocomplete="cc-number">')],
  ['dentro un componente della pagina', () => ombra(ACCESSO)],
  ['carta che si capisce solo da nome ed etichetta', () => CARTA],
];

for (const [nome, dentro] of CASI) {
  test(`r2 ${nome}`, async ({ app, shell, openTab, testServer }) => {
    // Una pagina di prova con una password prende l'avviso di sito sospetto, che tiene lui la tastiera: qui il sito è fidato.
    await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { safeBrowse: { trustedSites: ['127.0.0.1', 'localhost'] } } } }));
    const page = await testServer.openReady(openTab, pagina(dentro(testServer)));
    await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto._vista(); });
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto.pronta)).toBe(true);
    await page.waitForTimeout(800);
    expect(await app.evaluate(({ BrowserWindow }) => !!BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.avvisoSito.coperta()), 'niente avviso sopra').toBe(false);
    await tastieraAllaPagina(app);
    await batti(app, [...'passw0rd']);
    await page.waitForTimeout(700);
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto.barraVisibile())).toBe(false);
  });
}
