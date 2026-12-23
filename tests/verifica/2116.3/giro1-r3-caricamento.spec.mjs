// #2116.3 giro 1, rilievo 3: con un contenuto incorporato che non finisce mai di caricare, il difetto da segnalare, lo
// screenshot non parte.
import { test, expect } from '../../fixtures/electron.mjs';
import { apri, manda, quota, ROSA, STILE, VIDEO, serverMuto } from './aiuto.mjs';

for (const [nome, tag] of [['video incorporato', (u) => `<iframe src="${u}" style="${STILE}"></iframe>`], ['immagine', (u) => `<img src="${u}.png">`]]) {
  test(`r3 lo screenshot parte anche con un ${nome} che non finisce di caricare`, async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    const muto = await serverMuto();
    try {
      const video = testServer.html(VIDEO, { pubblico: true });
      const page = await apri(app, openTab, testServer, `<iframe id="video" src="${video}" style="${STILE}"></iframe> ${tag(muto.indirizzo)}`);
      const { url, ms } = await manda(app, page);
      console.log(`r3 ${nome}: ${ms} ms`);
      expect(url, 'lo screenshot non è partito').toBeTruthy();
      expect(await quota(app, page, url, await page.locator('#video').boundingBox(), ROSA)).toBeGreaterThan(0.8);
    } finally { muto.chiudi(); }
  });
}
