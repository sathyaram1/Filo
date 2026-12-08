// Verifica #1726.2: un «Partecipa» dentro il srcdoc di un widget d'altro sito, con la pagina che ha un srcdoc suo.

import { test, expect } from '../../fixtures/electron.mjs';

const ZOOM = 'zoommtg://zoom.us/join?confno=8123456789&pwd=abc';
const LINK = `<style>body{margin:0}</style><a id="z" href="${ZOOM}" style="position:fixed;left:0;top:0;width:300px;height:60px;display:block">Partecipa</a>`;

test.beforeEach(async ({ app }) => {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
  await app.evaluate(({ shell }) => {
    globalThis.__esterni = [];
    shell.openExternal = async (u) => { globalThis.__esterni.push(String(u)); };
  });
});

test('il widget d\'altro sito col link nel suo srcdoc, accanto al srcdoc della pagina: la domanda nomina il widget, non la pagina', async ({ shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const barra = shell.locator('#permesso-bar');
  const widget = testServer.html(`<style>body{margin:0}</style><iframe srcdoc="${LINK.replace(/"/g, '&quot;')}" style="position:fixed;left:0;top:0;width:400px;height:200px;border:0"></iframe>`, { pubblico: true });
  const page = await openTab(testServer.html(`<title>Calendario</title><style>body{margin:0}</style>
    <iframe src="${widget}" style="position:fixed;left:0;top:0;width:400px;height:200px;border:0"></iframe>
    <iframe srcdoc="<p>nota della pagina</p>" style="position:fixed;left:0;top:300px;width:300px;height:60px;border:0"></iframe>`));
  await expect.poll(() => page.frames().filter((f) => f.url() === 'about:srcdoc').length, { timeout: 10_000 }).toBe(2);
  await page.waitForTimeout(500);
  await page.mouse.click(40, 30);
  await expect(barra).toBeVisible({ timeout: 8000 });
  await expect(barra.locator('.permesso-oggetto')).toHaveText('Zoom');
  await expect(barra).toContainText('sito-pubblico.test');
  await expect(barra).not.toContainText('127.0.0.1');
});
