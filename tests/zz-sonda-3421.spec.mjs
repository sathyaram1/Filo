import { test, expect } from './fixtures/electron.mjs';
import { nelMondoDiFilo, paginaDelloStrato } from './helpers/riquadri.mjs';
import { menuDi, menuAperto } from './helpers/menuContestuale.mjs';

const PAG = `<!doctype html><html><body style="margin:0;height:900px"><p id="t">parola dentro una frase</p><button id="fs">pieno</button>
<script>document.getElementById('fs').addEventListener('click', () => document.documentElement.requestFullscreen());</script></body></html>`;
const stato = (app) => app.evaluate(({ BrowserWindow }) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return { cf: !!t.contentFullscreen, pf: !!t.pageFullscreen };
});
const esc = async (app, dove = 'scheda') => {
  await app.evaluate(({ BrowserWindow, webContents }, d) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    let wc = t.tabs.find((x) => x.id === t.activeId).view.webContents;
    if (d === 'menu') wc = t.strato.vista.webContents;
    if (d === 'riquadri') wc = t.riquadri.strati.get(wc).vista.webContents;
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    wc.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
  }, dove);
  await new Promise((r) => setTimeout(r, 1200));
};
async function pieno(app, openTab, testServer) {
  const page = await testServer.openReady(openTab, PAG);
  await page.locator('#fs').click();
  await expect.poll(async () => (await stato(app)).pf, { timeout: 8000 }).toBe(true);
  await new Promise((r) => setTimeout(r, 500));
  return page;
}
for (const dove of ['scheda', 'riquadri']) {
  test(`riquadro nello strato, Esc a ${dove}`, async ({ app, openTab, testServer }) => {
    const page = await pieno(app, openTab, testServer);
    await nelMondoDiFilo(app, page, () => globalThis.SN_FEEDBACK_UI.open());
    const s = await paginaDelloStrato(app, page);
    await expect(s.locator('.sn-fb-modal')).toBeVisible({ timeout: 8000 });
    await new Promise((r) => setTimeout(r, 500));
    await esc(app, dove);
    console.log('SONDA', dove, await s.locator('.sn-fb-modal').count(), JSON.stringify(await stato(app)));
    expect(await s.locator('.sn-fb-modal').count()).toBe(0);
    expect(await stato(app)).toEqual({ cf: true, pf: true });
    await esc(app);
    expect(await stato(app)).toEqual({ cf: false, pf: false });
  });
}
test('menu, freccia e poi Esc allo strato', async ({ app, openTab, testServer }) => {
  const page = await pieno(app, openTab, testServer);
  await page.locator('#t').click({ button: 'right' });
  await expect.poll(() => menuAperto(page)).toBe(true);
  await new Promise((r) => setTimeout(r, 300));
  await menuDi(page).locator('.sn-menu').first().press('ArrowDown');
  await esc(app, 'menu');
  expect(await menuAperto(page)).toBe(false);
  expect(await stato(app)).toEqual({ cf: true, pf: true });
  await esc(app);
  expect(await stato(app)).toEqual({ cf: false, pf: false });
});
test('subito dopo il menu, Esc senza attesa', async ({ app, openTab, testServer }) => {
  const page = await pieno(app, openTab, testServer);
  await page.locator('#t').click({ button: 'right' });
  await expect.poll(() => menuAperto(page), { intervals: [10] }).toBe(true);
  await esc(app);
  expect(await menuAperto(page)).toBe(false);
  expect(await stato(app)).toEqual({ cf: true, pf: true });
});
