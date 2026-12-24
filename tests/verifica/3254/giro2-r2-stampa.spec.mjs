// Giro 2 di #3254, rilievo 2: la scheda ancora nascosta apre la finestra di stampa del sistema.
import { test, expect } from '../../fixtures/electron.mjs';
import { RETE, su, modello, BOTTONE } from './aiuti.mjs';

test.use({ hostInPiu: [RETE] });

// print() tiene ferma la pagina finché la finestra del sistema è aperta: una pagina che non risponde più è quella finestra.
const laNascostaRisponde = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const t = tm.inGiudizio[0];
  if (!t) return 'nessuna nascosta';
  return Promise.race([
    t.view.webContents.executeJavaScript('window.__fatto ? "risponde" : "non ha ancora finito"'),
    new Promise((ok) => setTimeout(() => ok('ferma sulla finestra di stampa'), 500)),
  ]);
});

for (const [nome, js] of [['senza stampa (di controllo)', ''], ['che chiama la stampa', 'print();']]) {
  test(`r2 una scheda ancora nascosta ${nome} non mostra niente`, async ({ app, openTab, testServer }) => {
    await modello(app, 'pubblicita', 1400);
    const ad = su(testServer.html(`<title>PUBBLICITA</title><script>onload=function(){${js}window.__fatto=1}</script>`), RETE);
    const page = await openTab(testServer.html(BOTTONE(`window.open('${ad}','_blank','noopener')`), { pubblico: true }));
    await page.click('#b');
    await page.waitForTimeout(700);
    expect(await laNascostaRisponde(app)).toBe('risponde');
  });
}
