// #2116.3 giro 1, rilievo 1: un riquadro solo che non si riesce a controllare (vuoto con gli script vietati, anche
// nascosto, o piantato) toglie dallo screenshot anche il video accanto, che si era controllato.
import { test, expect } from '../../fixtures/electron.mjs';
import { apri, manda, quota, ROSA, STILE, VIDEO } from './aiuto.mjs';

const muti = {
  'vuoto e nascosto, con gli script vietati': () => '<iframe sandbox="allow-same-origin" src="about:blank" style="display:none"></iframe>',
  'vuoto e in vista, con gli script vietati': () => `<iframe sandbox style="${STILE}"></iframe>`,
  piantato: (s) => `<iframe src="${s.html('<!doctype html><body>annuncio<script>setTimeout(() => { for (;;); }, 1500)</script>', { pubblico: true })}" style="${STILE}"></iframe>`,
};
for (const [nome, corpo] of Object.entries(muti)) {
  test(`r1 il video resta in vista accanto a un riquadro ${nome}`, async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    const video = testServer.html(VIDEO, { pubblico: true });
    const page = await apri(app, openTab, testServer, `<iframe id="video" src="${video}" style="${STILE}"></iframe> ${corpo(testServer)}`);
    const { url, ms } = await manda(app, page);
    console.log(`r1 ${nome}: ${ms} ms`);
    expect(url, 'lo screenshot deve partire').toBeTruthy();
    expect(await quota(app, page, url, await page.locator('#video').boundingBox(), ROSA), 'il video è uscito grigio').toBeGreaterThan(0.8);
  });
}
