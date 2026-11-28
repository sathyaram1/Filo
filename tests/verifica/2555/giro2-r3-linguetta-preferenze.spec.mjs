// Verifica #2555 giro 2, rilievo 3: il menu a icone della linguetta non segue le Preferenze del tasto destro
// (grandezza delle icone e icone per riga), che il menu sopra le schede invece rispetta.

import { test, expect } from '../../fixtures/electron.mjs';
import { tastoDestro, aspettaMenu, apriEAspetta } from '../../helpers/menuLinguetta.mjs';

function nelMenu(app, fn) {
  return app.evaluate(({ BrowserWindow }, codice) => {
    const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'));
    return m ? m.webContents.executeJavaScript(`(${codice})()`) : null;
  }, fn.toString());
}

test('r3 con icone da 28 pixel e tre per riga, anche il menu della linguetta le usa', async ({ app, shell, testServer }) => {
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ menuIcone: { icona: 28, colonne: 3 } }));
  const id = await apriEAspetta(app, testServer.html('<title>Uno</title><p>uno'));
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Duplica'));
  const m = await nelMenu(app, () => {
    const g = document.querySelector('.griglia');
    const svg = g.querySelector('.cella svg');
    return { icona: Math.round(svg.getBoundingClientRect().width), colonne: getComputedStyle(g).gridTemplateColumns.split(' ').length };
  });
  expect(m).toEqual({ icona: 28, colonne: 3 });
});
