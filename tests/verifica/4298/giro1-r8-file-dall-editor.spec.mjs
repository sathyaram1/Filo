// #4298, verifica giro 1: nell'Editor l'avviso dopo Copia manda a trascinare la foto, che lì non dà il file.
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';

const nella = (p, id) => p.locator(`.gp-app[data-id="${id}"]`);
const aperta = (p) => p.evaluate(() => document.documentElement.classList.contains('pd-aperto'));
async function barra(p) {
  if (!await aperta(p)) await p.locator('.pd-striscia').click();
  await expect(nella(p, 'copri')).toBeInViewport({ ratio: 1 });
}

test('r8 con un peso massimo, l\'avviso dopo Copia dice una strada che nell\'Editor dà il file', async ({ app, openTab }) => {
  const ed = await openTab('filo://editor/editor.html');
  await ed.waitForFunction(() => document.querySelector('.pd-elemento[data-elemento="word-count"]'));
  await ed.click('#doc');
  await app.evaluate(async ({ clipboard, ClipboardItem, nativeImage }, f) => {
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([nativeImage.createFromPath(f).toPNG()], { type: 'image/png' }) })]);
  }, join(process.cwd(), 'tests', 'fixtures', 'marchi', 'foto-caffe.jpg'));
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    const wc = win._filoTabs.tabs.find((x) => x.id === win._filoTabs.activeId).view.webContents;
    wc.focus();
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'V', modifiers: ['control'] });
    wc.sendInputEvent({ type: 'keyUp', keyCode: 'V', modifiers: ['control'] });
  });
  const foto = ed.locator('#doc img');
  await expect(foto).toHaveCount(1);
  await foto.click();
  await expect.poll(() => ed.evaluate(() => !!window.SN_FOTO_RITOCCO?.attiva()?.pronta()), { timeout: 15_000 }).toBe(true);
  await barra(ed);
  await nella(ed, 'peso').click();
  const massimo = ed.locator('.gp-pagina input').first();
  await massimo.fill('0,1');
  await massimo.press('Enter');
  await ed.locator('.gp-torna').click();
  await nella(ed, 'copia').click();
  const avviso = ed.getByText(/^Copiata/).first();
  await expect(avviso).toBeVisible({ timeout: 15_000 });
  await expect(avviso).not.toContainText('si prende trascinando la foto');
});
