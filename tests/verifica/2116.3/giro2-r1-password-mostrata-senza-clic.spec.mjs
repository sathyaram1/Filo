// #2116.3 giro 2, rilievo 1: una password già compilata dal sito in un campo senza nome, mostrata senza un clic né un
// tasto, si legge nello screenshot se sta in un contenuto di un altro sito; nella pagina stessa è coperta.
import { test, expect } from '../../fixtures/electron.mjs';
import { apri, manda, ROSA_CSS, STILE } from './aiuto.mjs';

const rossi = (app, url) => app.evaluate(({ nativeImage }, u) => {
  const b = nativeImage.createFromDataURL(u).toBitmap(); let n = 0;
  for (let i = 0; i < b.length; i += 4) if (b[i + 2] > 200 && b[i + 1] < 90 && b[i] < 90) n++;
  return n;
}, url);
const CAMPO = `<input id="k" type="password" value="Gatto.Rosso.77" style="color:rgb(255,0,0);background:#fff;font:bold 20px sans-serif;width:180px;border:0">
  <span id="m" onmouseenter="k.type='text'">Vedi</span>`;

for (const dove of ['un contenuto di un altro sito', 'la pagina stessa']) {
  test(`r1 la password mostrata passando sopra col mouse in ${dove} è coperta`, async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    const incorporato = dove !== 'la pagina stessa';
    const u = testServer.html(`<!doctype html><body style="margin:0;background:${ROSA_CSS}">${CAMPO}</body>`, { pubblico: true });
    const page = await apri(app, openTab, testServer, incorporato ? `<iframe id="f" src="${u}" style="${STILE}"></iframe>` : CAMPO);
    const qui = incorporato ? page.frameLocator('#f') : page;
    await qui.locator('#m').hover();
    await expect(qui.locator('#k')).toHaveAttribute('type', 'text');
    const { url } = await manda(app, page);
    expect(url, 'lo screenshot deve partire').toBeTruthy();
    expect(await rossi(app, url), 'la password si legge nello screenshot').toBe(0);
  });
}
