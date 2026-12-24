import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';

for (const pieno of [false, true]) test(`riquadro di un altro sito, ${pieno ? 'con testo attorno' : 'da solo'}`, async ({ openTab, testServer }) => {
  const visti = [];
  let porta = 0;
  const server = createServer((req, res) => {
    visti.push(req.url);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    if (req.url === '/dentro') { res.end('<!doctype html><script>addEventListener("mousedown",()=>{fetch("/clic");window.open("/aperta")},true)</script><body><h1>ciao</h1>'); return; }
    if (req.url === '/fuori') { res.end(`<!doctype html><body style="margin:0">${pieno ? '<h1>testo</h1>' : ''}<iframe style="border:0;width:100vw;height:100vh" src="http://127.0.0.1:${porta}/dentro"></iframe>`); return; }
    res.end('x');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); porta = server.address().port;
  const page = await testServer.openReady(openTab, `<a href="http://sito-pubblico.test:${porta}/fuori" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
  await page.mouse.click(200, 200);
  await expect.poll(() => visti.includes('/dentro')).toBe(true);
  await new Promise((r) => setTimeout(r, 1000));
  await page.mouse.click(200, 200);
  await new Promise((r) => setTimeout(r, 900));
  console.log(visti.join(' '));
  server.closeAllConnections?.(); server.close();
  expect(visti.includes('/clic'), 'clic arrivato').toBe(true);
  expect(visti.includes('/aperta'), 'finestra aperta').toBe(true);
});
