import { test } from './fixtures/electron.mjs';

test('SONDA srcdoc', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><body><p>x</p></body>');
  const r = await page.evaluate(async () => {
    const f = document.createElement('iframe');
    f.srcdoc = '<p>scritto</p>';
    await new Promise((ok) => { f.addEventListener('load', ok, { once: true }); document.body.appendChild(f); });
    const leggi = async () => (await f.contentWindow.navigator.permissions.query({ name: 'camera' })).state;
    const a = await leggi();
    await new Promise((ok) => setTimeout(ok, 1500));
    return [a, await leggi()];
  });
  console.log('LETTO', JSON.stringify(r));
  console.log('MAIN', await app.evaluate(() => JSON.stringify([...(globalThis.__dbgOspitati || [])])));
});
