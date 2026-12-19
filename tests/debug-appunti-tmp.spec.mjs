import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { nelMondoDiFilo, statoDi } from './helpers/riquadri.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAfElEQVR4nAXBkQIAIAxF0T4sjuM4jsePx+PxOI7vZ3VOwzrqeCc62anO7bzesIEGPohBDmpwB280bKKJT2KSk5rcyZsNW2jhi1jkohZ38VbDNtr4Jja5qc3dvN2wgw5+iEMe6nAP7zTMkOFGGGmUcY1nDRMSLkKkKHHF0wef/nCBGwtw9wAAAABJRU5ErkJggg==', 'base64');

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
      const r = await chrome.runtime.sendMessage({ type: 'copy_image_to_clipboard', dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAfElEQVR4nAXBkQIAIAxF0T4sjuM4jsePx+PxOI7vZ3VOwzrqeCc62anO7bzesIEGPohBDmpwB280bKKJT2KSk5rcyZsNW2jhi1jkohZ38VbDNtr4Jja5qc3dvN2wgw5+iEMe6nAP7zTMkOFGGGmUcY1nDRMSLkKkKHHF0wef/nCBGwtw9wAAAABJRU5ErkJggg==' });
      out.push('copy main ' + JSON.stringify(r));
    } catch (e) { out.push('cm err ' + e); }
    return out;
  }, img);
  console.log('PASSI', JSON.stringify(passi, null, 1));
  const main = await app.evaluate(async ({ clipboard, ClipboardItem, nativeImage }) => {
    const out = [];
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAfElEQVR4nAXBkQIAIAxF0T4sjuM4jsePx+PxOI7vZ3VOwzrqeCc62anO7bzesIEGPohBDmpwB280bKKJT2KSk5rcyZsNW2jhi1jkohZ38VbDNtr4Jja5qc3dvN2wgw5+iEMe6nAP7zTMkOFGGGmUcY1nDRMSLkKkKHHF0wef/nCBGwtw9wAAAABJRU5ErkJggg==', 'base64');
    const stato = async (n) => {
      let tipi = [];
      try { tipi = (await clipboard.read()).map((v) => v.types.join('+')); } catch (e) { tipi = ['readerr ' + e]; }
      out.push(n + ' has=' + await clipboard.has('image/png') + ' read=' + JSON.stringify(tipi));
    };
    const rotta = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVQImWP8z8DwnwEJMDKgAQYGAH8IBAFwbpVFAAAAAElFTkSuQmCC', 'base64');
    out.push('rotta vuota=' + nativeImage.createFromBuffer(rotta).isEmpty() + ' buona vuota=' + nativeImage.createFromBuffer(png).isEmpty() + ' testo vuota=' + nativeImage.createFromBuffer(Buffer.from('ciao')).isEmpty());
    const prove = {
      blob: () => clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]),
      promessa: () => clipboard.write([new ClipboardItem({ 'image/png': Promise.resolve(new Blob([png], { type: 'image/png' })) })]),
      grande: () => {
        const img = nativeImage.createFromBuffer(png).resize({ width: 64, height: 64 });
        return clipboard.write([new ClipboardItem({ 'image/png': new Blob([img.toPNG()], { type: 'image/png' }) })]);
      },
      u8: () => clipboard.write([new ClipboardItem({ 'image/png': new Blob([new Uint8Array(png)], { type: 'image/png' }) })]),
      misto: () => clipboard.write([new ClipboardItem({ 'text/plain': new Blob(['x'], { type: 'text/plain' }), 'image/png': new Blob([png], { type: 'image/png' }) })]),
      testo: () => clipboard.write([new ClipboardItem({ 'text/plain': new Blob(['ciao'], { type: 'text/plain' }), 'text/html': new Blob(['<b>ciao</b>'], { type: 'text/html' }) })]),
    };
    for (const [n, f] of Object.entries(prove)) {
      await clipboard.clear();
      try { await f(); } catch (e) { out.push(n + ' err ' + e); }
      await stato(n);
    }
    if (typeof clipboard.writeImage === 'function') {
      await clipboard.clear();
      clipboard.writeImage(nativeImage.createFromBuffer(png));
      await stato('writeImage');
    }
    return out;
  });
  console.log('MAIN', main);
  const home = await openTab('filo://options/options.html');
  await home.bringToFront();
  await home.locator('body').click();
  const r = await home.evaluate(async (b64) => {
    try {
      const bin = atob(b64); const a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': new Blob([a], { type: 'image/png' }) })]);
      return 'ok focus=' + document.hasFocus();
    } catch (e) { return 'err ' + e + ' focus=' + document.hasFocus(); }
  }, PNG.toString('base64'));
  console.log('RENDERER', r, await app.evaluate(({ clipboard }) => clipboard.has('image/png')));
  expect(1).toBe(1);
});
