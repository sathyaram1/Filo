import { test } from './fixtures/electron.mjs';

const dormi = (ms) => new Promise((r) => setTimeout(r, ms));
for (const [nome, html] of [['corta', '<h1>x</h1>'], ['titolo', '<title>S</title><h1>x</h1>'], ['ok', '<title>S</title><h1 id="ok">Testo della pagina</h1>']]) {
  test(nome, async ({ app, openTab, testServer }) => {
    await openTab(testServer.html(html));
    const r = await Promise.race([app.evaluate(() => 1), dormi(8000).then(() => 'APPESO')]);
    console.log(nome, r);
  });
}
