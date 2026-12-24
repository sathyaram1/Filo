import { test } from './fixtures/electron.mjs';

test('fcp', async ({ app, openTab, testServer }) => {
  for (const corpo of ['<h1>ciao</h1>', '<div></div><script>document.querySelector("div").attachShadow({mode:"closed"}).innerHTML="<p>testo</p>"</script>', '<style>body:before{content:"Caricamento";font-size:40px}</style>']) {
    const p = await testServer.openReady(openTab, corpo);
    for (const ms of [500, 1500, 3000]) {
      await new Promise((r) => setTimeout(r, ms));
      console.log('FCP', ms, corpo.slice(0, 20), JSON.stringify(await p.evaluate(() => [document.visibilityState, performance.now(), performance.getEntriesByType('paint').map((e) => [e.name, e.startTime])])));
    }
  }
});
