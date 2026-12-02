// Sonda temporanea (#1871): cosa arriva dal registro per ogni rifiuto. Da togliere.
import { test } from './fixtures/electron.mjs';
import fs from 'node:fs';

const B = '<button id="b" style="position:fixed;left:0;top:0;width:200px;height:40px">b</button>';
const CASI = {
  script: `${B}<script>b.onclick=()=>{location.href='file:///tmp/c.pdf'}</script>`,
  modulo: `${B}<form id="f" action="file:///tmp/k.pdf"></form><script>b.onclick=()=>{f.submit()}</script>`,
  dati: `<a id="b" href="data:text/html,ciao" style="position:fixed;left:0;top:0;width:200px;height:40px;display:block">a</a>`,
  finestraDati: `${B}<script>b.onclick=()=>{window.open('data:text/html,ciao')}</script>`,
  linkBlank: `<a id="b" target="_blank" href="file:///tmp/n.pdf" style="position:fixed;left:0;top:0;width:200px;height:40px;display:block">a</a>`,
  riquadroTop: `<iframe style="position:fixed;left:0;top:0;width:300px;height:60px;border:0" srcdoc="<a target=_top href='file:///tmp/m.pdf' style='display:block;width:200px;height:40px'>m</a>"></iframe>`,
  riquadroDentro: `<iframe style="position:fixed;left:0;top:0;width:300px;height:60px;border:0" srcdoc="<a href='file:///tmp/l.pdf' style='display:block;width:200px;height:40px'>l</a>"></iframe>`,
  riquadroSrc: `${B}<iframe id="q"></iframe><script>b.onclick=()=>{q.src='file:///tmp/q.html'}</script>`,
};

test('sonda', async ({ app, openTab, testServer }) => {
  test.setTimeout(240_000);
  const righe = [];
  for (const [nome, html] of Object.entries(CASI)) {
    const page = await openTab(testServer.html(`<title>${nome}</title>${html}`));
    const u = page.url();
    await app.evaluate(async ({ webContents }, url) => {
      globalThis.__sonda = [];
      const wc = webContents.getAllWebContents().find((w) => w.getURL() === url);
      wc.on('frame-created', (_e, d) => globalThis.__sonda.push({ frameCreated: true, url: d.frame && d.frame.url }));
      wc.on('did-create-window', () => globalThis.__sonda.push({ didCreateWindow: true }));
      try {
        if (!wc.debugger.isAttached()) wc.debugger.attach('1.3');
        wc.debugger.on('message', (_e, m, p) => {
          if (/^(Network\.(dataReceived|loadingFinished|responseReceivedExtraInfo|requestWillBeSentExtraInfo))/.test(m)) return;
          globalThis.__sonda.push({ m, p: JSON.stringify(p).slice(0, 400) });
        });
        for (const d of ['Log.enable', 'Audits.enable', 'Media.enable', 'Page.enable', 'Network.enable']) await wc.debugger.sendCommand(d).catch((e) => globalThis.__sonda.push({ err: d + String(e) }));
      } catch (err) { globalThis.__sonda.push({ dbg: String(err) }); }
    }, u);
    await page.waitForTimeout(500);
    await app.evaluate(() => { globalThis.__sonda.push({ clic: true }); });
    await page.mouse.click(40, 20);
    await page.waitForTimeout(1500);
    const s = await app.evaluate(() => globalThis.__sonda);
    righe.push(`== ${nome}\n${s.map((x) => JSON.stringify(x)).join('\n')}`);
  }
  fs.writeFileSync('/tmp/filo-lavori/sonda-1871.txt', righe.join('\n'));
});
