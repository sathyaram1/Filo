import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from '../../fixtures/electron.mjs';

test('la foto aperta, prima e dopo', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  const f = pathToFileURL(join(process.cwd(), 'tests', 'fixtures', 'marchi', 'foto-gatto.jpg')).href;
  const prima = app.windows();
  await app.evaluate(({ BrowserWindow }, url) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(url, { fileDelComputer: true }); }, f);
  await new Promise((ok) => setTimeout(ok, 4000));
  const w = app.windows().filter((x) => !prima.includes(x)).pop();
  console.log(w && w.url().slice(0, 80));
  if (w) await w.screenshot({ path: 'tests/.shots/confronto-foto.png' });
  const g = await openTab('filo://foto/foto.html');
  await g.waitForTimeout(1000);
  await g.screenshot({ path: 'tests/.shots/confronto-pagina.png' });
});
