import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { nelMondoDiFilo, statoDi } from './helpers/riquadri.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVQImWP8z8DwnwEJMDKgAQYGAH8IBAFwbpVFAAAAAElFTkSuQmCC', 'base64');

test('diagnosi', async ({ app, openTab, testServer }) => {
  const img = testServer.asset(PNG, 'image/png');
  const page = await testServer.openReady(openTab, `<!doctype html><body><img id="foto" src="${img}" width="160" height="90"></body>`);
  await page.waitForFunction(() => document.getElementById('foto').complete);
  const menu = menuDi(page);
  await page.locator('#foto').click({ button: 'right' });
  await menu.locator('.sn-menu-row:not(.sn-menu-altro) [data-sn-verbo="copy"]').click();
  await page.waitForTimeout(3000);
  console.log('TOAST', JSON.stringify(await statoDi(app, page, '.sn-toast')));
  console.log('HAS', await app.evaluate(({ clipboard }) => clipboard.has('image/png')));
  const passi = await nelMondoDiFilo(app, page, async (src) => {
    const out = [];
    try { const r = await fetch(src); out.push('fetch ' + r.status + ' ' + (await r.blob()).type); } catch (e) { out.push('fetch err ' + e); }
    try {
      const r = await chrome.runtime.sendMessage({ type: 'image_bytes', url: src });
      out.push('image_bytes ' + JSON.stringify(r).slice(0, 120));
    } catch (e) { out.push('ib err ' + e); }
    try {
      const r = await chrome.runtime.sendMessage({ type: 'copy_image_to_clipboard', dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVQImWP8z8DwnwEJMDKgAQYGAH8IBAFwbpVFAAAAAElFTkSuQmCC' });
      out.push('copy main ' + JSON.stringify(r));
    } catch (e) { out.push('cm err ' + e); }
    return out;
  }, img);
  console.log('PASSI', JSON.stringify(passi, null, 1));
  const main = await app.evaluate(async ({ clipboard, ClipboardItem }) => {
    try {
      await clipboard.write([new ClipboardItem({ 'image/png': new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVQImWP8z8DwnwEJMDKgAQYGAH8IBAFwbpVFAAAAAElFTkSuQmCC', 'base64')], { type: 'image/png' }) })]);
      return 'ok ' + await clipboard.has('image/png') + ' ' + typeof ClipboardItem;
    } catch (e) { return 'err ' + e; }
  });
  console.log('MAIN', main);
  expect(1).toBe(1);
});
