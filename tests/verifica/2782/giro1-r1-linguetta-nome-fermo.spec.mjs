// Verifica #2782, giro 1, rilievo 1: nel menu della linguetta il nome compare sopra le icone e le icone non si muovono,
// né al primo nome (la riga vuota a riposo è più bassa di quella col nome) né dopo.

import { test, expect } from '../../fixtures/electron.mjs';
import { tastoDestro, aspettaMenu, apriEAspetta, fotoDelMenu } from '../../helpers/menuLinguetta.mjs';

function nelMenuDellaShell(app, fn) {
  return app.evaluate(({ BrowserWindow }, codice) => {
    const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'));
    if (!m) return null;
    const b = m.getBounds();
    return m.webContents.executeJavaScript(`(${codice})()`).then((r) => ({ ...r, finestra: [b.x, b.y, b.width, b.height] }));
  }, fn.toString());
}
function freccia(app) {
  return app.evaluate(({ BrowserWindow }) => {
    const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'));
    for (const type of ['keyDown', 'keyUp']) m.webContents.sendInputEvent({ type, keyCode: 'Right' });
  });
}

test('r1 menu della linguetta: il nome sopra le icone, le icone ferme sullo schermo', async ({ app, shell, testServer }) => {
  test.setTimeout(90_000);
  const id = await apriEAspetta(app, testServer.html('<title>Uno</title><p>uno'));
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Duplica'));
  const misura = () => nelMenuDellaShell(app, () => {
    const r = (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
    const nome = document.querySelector('.nome');
    return {
      celle: [...document.querySelectorAll('.griglia .cella')].map(r),
      nome: nome ? r(nome) : null,
      testo: nome ? nome.textContent : '',
      tagliato: nome ? nome.scrollWidth > nome.clientWidth + 1 : null,
    };
  });
  // Il menu entra con un passaggio breve: si misura a passaggio finito.
  await new Promise((ok) => setTimeout(ok, 600));
  const prima = await misura();
  const schermo = (m) => m.celle.map((c) => [c[0] + m.finestra[0], c[1] + m.finestra[1]]);
  for (let i = 0; i < prima.celle.length; i++) {
    await freccia(app);
    await expect.poll(async () => (await misura()).testo).not.toBe('');
    const ora = await misura();
    if (i === 0) await fotoDelMenu(app, 'tests/.shots/2782-g1-linguetta.png');
    expect(ora.nome[1] + ora.nome[3], `nome sopra le icone: ${ora.testo}`).toBeLessThanOrEqual(ora.celle[0][1] + 1);
    expect(schermo(ora), `icone ferme: ${ora.testo}`).toEqual(schermo(prima));
    expect(ora.tagliato, `nome intero: ${ora.testo}`).toBe(false);
  }
});
