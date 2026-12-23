// Esplorazione, da cancellare: pagine pesanti e tempi.
import { test } from '../../fixtures/electron.mjs';
import { apri, manda, quota, ROSA, GRIGIO, STILE, VIDEO } from './aiuto.mjs';

const molti = (n) => `<script>const f = document.createDocumentFragment(); for (let i = 0; i < ${n}; i++) { const p = document.createElement('p'); p.innerHTML = '<span>riga <b>' + i + '</b></span>'; f.append(p); } document.body.append(f);</script>`;
const chiuso = `<div id="o"></div><script>o.attachShadow({ mode: 'closed' }).innerHTML = '<input placeholder="Cerca" value="pizza">'</script>`;
const casi = {
  leggera: '',
  pesante: molti(60000),
  pesanteCampo: `<input value="ciao">${molti(60000)}`,
  pesanteChiuso: chiuso + molti(60000),
};
for (const [nome, corpo] of Object.entries(casi)) {
  test(`esplora ${nome}`, async ({ app, openTab, testServer }) => {
    test.setTimeout(120_000);
    const page = await apri(app, openTab, testServer, `<iframe id="video" src="${testServer.html(VIDEO, { pubblico: true })}" style="${STILE}"></iframe>${corpo}`);
    const { url, ms } = await manda(app, page);
    const b = await page.locator('#video').boundingBox();
    console.log(`CASO ${nome.padEnd(16)} ms=${ms} ${url ? `rosa=${await quota(app, page, url, b, ROSA)} grigio=${await quota(app, page, url, b, GRIGIO)}` : 'NESSUNA FOTO'}`);
  });
}
