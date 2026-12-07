// Verifica #1824.1 giro 1, rilievo 1: il «Partecipa» a Zoom nel riquadro di un altro sito che apre una finestra nuova o
// porta via la pagina intera chiede col nome del riquadro, non della pagina che lo ospita.
import { test, expect } from '../../fixtures/electron.mjs';

const ZOOM = 'zoommtg://zoom.us/join?confno=8123456789&pwd=abc';

test.beforeEach(async ({ app, shell }) => {
  expect(shell).toBeTruthy();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
  await app.evaluate(({ shell }) => {
    globalThis.__esterni = [];
    shell.openExternal = async (u) => { globalThis.__esterni.push(String(u)); };
  });
});

for (const target of ['_blank', '_top']) {
  test(`r1 Partecipa con target=${target} nel riquadro di un altro sito chiede col nome del riquadro`, async ({ shell, openTab, testServer }) => {
    test.setTimeout(60_000);
    const barra = shell.locator('#permesso-bar');
    const dentro = testServer.html(`<style>body{margin:0}</style><a href="${ZOOM}" target="${target}" style="position:fixed;left:0;top:0;width:300px;height:60px;display:block">Partecipa</a>`, { pubblico: true });
    const page = await openTab(testServer.html(`<title>Calendario</title><style>body{margin:0}</style>
      <iframe src="${dentro}" style="position:fixed;left:0;top:0;width:400px;height:200px;border:0"></iframe>`));
    await expect.poll(() => page.frames().some((f) => f.url().includes('sito-pubblico.test')), { timeout: 10_000 }).toBe(true);
    await page.waitForTimeout(500);
    await page.mouse.click(40, 30);
    await expect(barra).toBeVisible({ timeout: 8000 });
    await expect(barra).toContainText('sito-pubblico.test');
    await expect(barra).not.toContainText('127.0.0.1');
  });
}
