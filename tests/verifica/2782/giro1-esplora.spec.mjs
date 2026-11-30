import { test, expect } from '../../fixtures/electron.mjs';

test('esplora linguetta', async ({ app, shell, testServer }) => {
  const { tastoDestro, aspettaMenu, apriEAspetta, fotoDelMenu } = await import('../../helpers/menuLinguetta.mjs');
  const id = await apriEAspetta(app, testServer.html('<title>Uno</title><p>uno'));
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Duplica'));
  const misura = () => app.evaluate(({ BrowserWindow }) => {
    const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'));
    const b = m.getBounds();
    return m.webContents.executeJavaScript(`(() => { const n = document.querySelector('.nome'); const r = n.getBoundingClientRect(); const c = document.querySelector('.griglia .cella').getBoundingClientRect();
      const cs = getComputedStyle(n); return { nomeTop: r.top, nomeH: r.height, cellaTop: c.top, html: n.outerHTML.slice(0, 300), h: cs.height, disp: cs.display, bodyH: document.body.getBoundingClientRect().height }; })()`).then((r) => ({ ...r, finestra: [b.x, b.y, b.width, b.height] }));
  });
  await new Promise((ok) => setTimeout(ok, 600));
  const out = [await misura()];
  await fotoDelMenu(app, 'tests/.shots/2782-g1-linguetta-riposo.png');
  for (let i = 0; i < 3; i++) {
    await app.evaluate(({ BrowserWindow }) => {
      const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'));
      for (const type of ['keyDown', 'keyUp']) m.webContents.sendInputEvent({ type, keyCode: 'Right' });
    });
    await new Promise((ok) => setTimeout(ok, 300));
    out.push(await misura());
    if (i === 0) await fotoDelMenu(app, 'tests/.shots/2782-g1-linguetta-blocca.png');
  }
  console.log(JSON.stringify(out, null, 1));
  expect(out.length).toBe(4);
});
