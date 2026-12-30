import { test, expect } from '../../fixtures/electron.mjs';
import { chiediAllAiuto, pixelRosa } from './aiuto.mjs';

for (const valore of ['4111 1111 1111 1111 12/27', '4111 1111 1111 1111, 12/27', '4111 1111 1111 1111 (12/27)', '12/27 4111 1111 1111 1111']) {
  test(`r2 nella foto per l’Aiuto il campo con «${valore}» è coperto`, async ({ app, shell, openTab, testServer }) => {
    test.setTimeout(90_000);
    const page = await testServer.openReady(openTab, `<!doctype html><title>Modulo</title><body><h1>Modulo</h1>
      <input id="c" name="x1" style="width:420px;height:40px;border:0;font-size:18px;background:rgb(201,37,133);color:#fff"><button>Vai</button></body>`);
    await page.fill('#c', valore);
    const { immagine } = await chiediAllAiuto(app, shell, page);
    expect(immagine).toMatch(/^data:image\/jpeg/);
    expect(await pixelRosa(app, immagine)).toBeLessThan(20);
  });
}
