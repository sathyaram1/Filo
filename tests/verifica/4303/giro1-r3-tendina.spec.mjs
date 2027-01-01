// #4303 giro 1, rilievo 3: in una tendina le lettere scelgono la voce, e la barra non le prende.
import { test, expect } from '../../fixtures/electron.mjs';
import { batti, tastieraAllaPagina } from '../../helpers/barraIndirizzo.mjs';

test('r3 in una tendina «mon» sceglie Monza e la barra non compare', async ({ app, openTab, testServer }) => {
  const voci = ['Agrigento', 'Milano', 'Modena', 'Monza', 'Roma'].map((x) => `<option>${x}</option>`).join('');
  const page = await testServer.openReady(openTab, `<!doctype html><title>Modulo</title><body><label>Provincia <select id="s">${voci}</select></label></body>`);
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto._vista(); });
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto.pronta)).toBe(true);
  await tastieraAllaPagina(app);
  await batti(app, ['Tab']);
  await expect(page.locator('#s')).toBeFocused();
  await batti(app, [...'mon']);
  await expect(page.locator('#s')).toHaveValue('Monza');
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto.barraVisibile())).toBe(false);
});
