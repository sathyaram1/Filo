import { test, expect } from '../../fixtures/electron.mjs';

const ZOOM = 'zoommtg://zoom.us/join?confno=8123456789&pwd=abc';
const link = (t) => `<title>R</title><style>body{margin:0}</style>
  <a id="z" href="${ZOOM}" ${t} style="position:fixed;left:0;top:0;width:300px;height:60px;display:block">Partecipa</a>`;

for (const [nome, target, pubblico] of [['stesso sito', '', false], ['altro sito', '', true], ['altro sito _blank', 'target="_blank"', true]]) {
  test(`sonda riquadro ${nome}`, async ({ app, shell, openTab, testServer }) => {
    test.setTimeout(60_000);
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
    await app.evaluate(({ shell: s, session }) => {
      globalThis.__esterni = [];
      s.openExternal = async (u) => { globalThis.__esterni.push(String(u)); };
    });
    const dentro = testServer.html(link(target), { pubblico });
    const page = await openTab(testServer.html(`<title>Ospite</title><style>body{margin:0}</style>
      <iframe src="${dentro}" style="position:fixed;left:0;top:0;width:400px;height:200px;border:0"></iframe>`));
    await expect.poll(() => page.frames().length, { timeout: 10_000 }).toBe(2);
    await page.waitForTimeout(800);
    await page.mouse.click(40, 30);
    await page.waitForTimeout(3000);
    const barra = await shell.evaluate(() => { const b = document.getElementById('permesso-bar'); return b && !b.hidden ? b.textContent : null; });
    const toast = await shell.evaluate(() => [...document.querySelectorAll('#shell-notifs > .shell-notif')].map((c) => c.textContent));
    console.log(nome, JSON.stringify({ barra, toast, esterni: await app.evaluate(() => globalThis.__esterni) }));
  });
}
