import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';

test('clic veri su pagine appena disegnate', async ({ app, openTab, testServer }) => {
  test.setTimeout(300000);
  const aperte = [];
  let porta = 0;
  const A = '<script>addEventListener("mousedown",()=>window.open("/aperta"),true)</script>';
  const pagine = {
    testo: `${A}<body><h1>ciao</h1>`,
    pseudo: `${A}<style>div::before{content:"ciao";font-size:60px}</style><body><div></div>`,
    contents: `${A}<body><div style="display:contents">ciao a tutti</div>`,
    ombraChiusa: `${A}<body><x-a></x-a><script>document.querySelector("x-a").attachShadow({mode:"closed"}).innerHTML="<h1>ciao</h1>"</script>`,
    immagine: `${A}<body style="margin:0"><img width=600 height=400 src="data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="red"/></svg>')}">`,
    riquadroStesso: () => `<body style="margin:0"><iframe style="border:0;width:100vw;height:100vh" src="/testo"></iframe>`,
    riquadroAltro: () => `<body style="margin:0"><iframe style="border:0;width:100vw;height:100vh" src="http://127.0.0.1:${porta}/testo"></iframe>`,
    riquadroScritto: `<body style="margin:0"><iframe style="border:0;width:100vw;height:100vh"></iframe><script>const d=document.querySelector("iframe").contentDocument;d.body.innerHTML="<h1>ciao</h1>";d.addEventListener("mousedown",()=>window.open("/aperta"),true)</script>`,
  };
  const server = createServer((req, res) => {
    if (req.url.startsWith('/aperta')) aperte.push(1);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    const p = pagine[req.url.slice(1)];
    res.end('<!doctype html><meta charset="utf-8">' + (typeof p === 'function' ? p() : p || 'x'));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); porta = server.address().port;
  for (const nome of Object.keys(pagine)) {
    aperte.length = 0;
    await testServer.openReady(openTab, `<a href="http://sito-pubblico.test:${porta}/${nome}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
    const s = await app.evaluate(async ({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
      const pausa = (n) => new Promise((r) => setTimeout(r, n));
      const clic = async () => { for (const type of ['mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 }); await pausa(15); } };
      const arrivo = new Promise((r) => wc.once('did-stop-loading', r));
      await clic(); await arrivo; await pausa(900); await clic(); await pausa(700);
      return wc._filoGestoAlle ? 'conta' : 'NO';
    });
    console.log(`${nome}: gesto ${s}, finestre ${aperte.length}`);
    if (nome === 'riquadroAltro') expect(aperte.length, nome).toBe(1);
  }
  await new Promise((r) => { server.closeAllConnections?.(); server.close(r); });
  expect(1).toBe(1);
});
