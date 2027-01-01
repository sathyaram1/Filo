// #4303 giro 3, rilievo 5: la domanda ripresa dopo Esc torna com'era, senza la lettera battuta per far comparire la barra.
import { test, expect } from '../../fixtures/electron.mjs';
import { batti, tastieraAllaPagina } from '../../helpers/barraIndirizzo.mjs';

const chat = (app, cosa) => app.evaluate(({ BrowserWindow }, cosa) => {
  const c = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto;
  if (cosa === 'prepara') c._vista();
  return cosa === 'barra' ? c.barraVisibile() : c.pronta;
}, cosa);

test('r5 la riga col testo di prima rimette la domanda com’era', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<!doctype html><title>Articolo</title><body><p>Testo</p></body>');
  await chat(app, 'prepara');
  await expect.poll(() => chat(app)).toBe(true);
  const pagina = app.windows().find((p) => p.url().includes('accanto=1'));
  await tastieraAllaPagina(app);
  await batti(app, [...'cosa', 'Space', ...'vuol', 'Space', ...'dire']);
  await expect(pagina.locator('#input')).toHaveValue('cosa vuol dire');
  await batti(app, ['Escape']);
  await expect.poll(() => chat(app, 'barra')).toBe(false);
  await tastieraAllaPagina(app);
  await batti(app, ['x']);
  await expect.poll(() => chat(app, 'barra')).toBe(true);
  await pagina.locator('.dash-barra-lasciato').click();
  await expect(pagina.locator('#input')).toHaveValue('cosa vuol dire');
});
