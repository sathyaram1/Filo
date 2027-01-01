// #4303 giro 3, rilievo 3: il riquadro bloccato di un altro sito (una pubblicità) non toglie la barra a tutta la pagina.
import { test, expect } from '../../fixtures/electron.mjs';
import { batti, tastieraAllaPagina } from '../../helpers/barraIndirizzo.mjs';

const chat = (app, cosa) => app.evaluate(({ BrowserWindow }, cosa) => {
  const c = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto;
  if (cosa === 'prepara') c._vista();
  return cosa === 'barra' ? c.barraVisibile() : c.pronta;
}, cosa);

test('r3 un articolo con un riquadro pubblicitario occupato: scrivendo la barra compare', async ({ app, openTab, testServer }) => {
  const occupato = testServer.html('<script>setTimeout(() => { const t = Date.now(); while (Date.now() - t < 20000); }, 1500);</script>pubblicità').replace('127.0.0.1', 'localhost');
  const page = await testServer.openReady(openTab, `<!doctype html><title>Articolo</title><body><p>Testo</p><iframe src="${occupato}"></iframe></body>`);
  await chat(app, 'prepara');
  await expect.poll(() => chat(app)).toBe(true);
  await page.waitForTimeout(2500);
  await tastieraAllaPagina(app);
  await batti(app, [...'riassumi']);
  await expect.poll(() => chat(app, 'barra')).toBe(true);
});
