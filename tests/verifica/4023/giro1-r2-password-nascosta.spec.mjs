// Verifica di #4023, giro 1: una password in un componente chiuso della pagina non finisce in chiaro nella fila.
import { test, expect } from '../../fixtures/electron.mjs';
import { impostazioni } from '../../helpers/cassaforte.mjs';
import { tastieraAllaPagina } from '../../helpers/barraIndirizzo.mjs';

test('r2 la password in un componente chiuso resta alla pagina col puntatore accanto al «+»', async ({ app, shell, openTab, testServer }) => {
  await impostazioni(app, { security: { safeBrowse: { trustedSites: ['127.0.0.1', 'localhost'] } } });
  const page = await testServer.openReady(openTab, `<!doctype html><title>Accedi</title><body><div id="h"></div><script>
    const r = document.getElementById('h').attachShadow({ mode: 'closed' });
    r.innerHTML = '<input type="password" style="width:300px;height:40px">'; window.campo = r.firstChild;</script></body>`);
  await tastieraAllaPagina(app);
  await page.mouse.click(60, 25);
  await expect.poll(() => page.evaluate(() => document.activeElement.id)).toBe('h');
  const b = await shell.locator('.scrivi').boundingBox();
  await shell.mouse.move(b.x + 40, b.y + 15);
  await shell.mouse.move(b.x + 44, b.y + 15);
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const wc = tm.tabs.find((t) => t.id === tm.activeId).view.webContents;
    for (const keyCode of 'segreta') for (const type of ['keyDown', 'char', 'keyUp']) wc.sendInputEvent({ type, keyCode });
  });
  await expect.poll(() => page.evaluate(() => window.campo.value)).toBe('segreta');
  await expect(shell.locator('.scrivi-campo')).toHaveValue('');
});
