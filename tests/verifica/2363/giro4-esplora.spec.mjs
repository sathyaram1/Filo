import { test } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

test('foto della home e foto che riceve il modello', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'tests/.shots/g4-home.png' });
  const dataUrl = await app.evaluate(async ({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const tab = tm.tabs.find((t) => t.id === tm.activeId);
    const Foto = require(require('path').join(process.cwd(), 'src/main/services/fotoDellaPagina'));
    const r = await Foto.fotoPerModello(tab.view.webContents);
    return r.ok ? r.img.toDataURL() : `no:${r.code}`;
  });
  if (dataUrl.startsWith('data:')) require('node:fs').writeFileSync('tests/.shots/g4-home-modello.png', Buffer.from(dataUrl.split(',')[1], 'base64'));
  else console.log(dataUrl);
});
