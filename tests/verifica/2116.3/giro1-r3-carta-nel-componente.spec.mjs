// #2116.3 giro 1, rilievo 3: la carta scritta in un riquadro di un altro sito che sta dentro un componente della pagina,
// o in un <object>, non si ritrova: lo screenshot non parte invece di coprire il solo campo.
import { test, expect } from '../../fixtures/electron.mjs';
import { apri, manda, quota, ROSA, ROSA_CSS, STILE } from './aiuto.mjs';

const forme = {
  'un componente della pagina': (u) => `<div id="o"></div><script>o.attachShadow({ mode: 'open' }).innerHTML = '<iframe id="f" src="${u}" style="${STILE}"></iframe>'</script>`,
  'un elemento object': (u) => `<object id="f" data="${u}" type="text/html" style="${STILE}"></object>`,
};
for (const [nome, corpo] of Object.entries(forme)) {
  test(`r3 con la carta in un riquadro dentro ${nome} lo screenshot parte col resto in vista`, async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    const carta = testServer.html(`<!doctype html><body style="margin:0;background:${ROSA_CSS}"><input autocomplete="cc-number" value="4111 1111 1111 1111"></body>`, { pubblico: true });
    const page = await apri(app, openTab, testServer, corpo(carta));
    const { url } = await manda(app, page);
    expect(url, 'lo screenshot non è partito').toBeTruthy();
    expect(await quota(app, page, url, await page.locator('#f').boundingBox(), ROSA)).toBeGreaterThan(0.5);
  });
}
