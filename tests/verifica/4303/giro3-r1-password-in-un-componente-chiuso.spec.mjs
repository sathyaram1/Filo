// #4303 giro 3, rilievo 1: dove a schermo c'è un campo per password la barra non si apre, nemmeno se il campo sta in un
// componente chiuso o in un riquadro che la pagina ha scritto da sé.
import { test, expect } from '../../fixtures/electron.mjs';
import { batti, tastieraAllaPagina } from '../../helpers/barraIndirizzo.mjs';

const chat = (app, cosa) => app.evaluate(({ BrowserWindow }, cosa) => {
  const c = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto;
  if (cosa === 'prepara') c._vista();
  return cosa === 'barra' ? c.barraVisibile() : c.pronta;
}, cosa);

for (const [dove, dentro] of [
  ['in un componente chiuso', '<div id="h"></div><script>h.attachShadow({ mode: \'closed\' }).innerHTML = \'<input type="password" style="width:300px">\';</script>'],
  ['in un riquadro scritto dalla pagina', '<iframe id="f"></iframe><script>f.contentDocument.body.innerHTML = \'<input type="password">\';</script>'],
]) {
  test(`r1 password in vista ${dove}: la barra non si apre`, async ({ app, openTab, testServer }) => {
    await testServer.openReady(openTab, `<!doctype html><title>Accedi</title><body>${dentro}</body>`);
    await chat(app, 'prepara');
    await expect.poll(() => chat(app)).toBe(true);
    await tastieraAllaPagina(app);
    await batti(app, [...'passw0rd']);
    await new Promise((r) => setTimeout(r, 900));
    expect(await chat(app, 'barra')).toBe(false);
  });
}
