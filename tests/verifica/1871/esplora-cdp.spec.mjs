import { test } from '../../fixtures/electron.mjs';

const casi = {
  ombra: `<div id="h"></div><script>
      var r = document.getElementById('h').attachShadow({ mode: 'closed' });
      r.innerHTML = '<a target="_blank" href="file:///C:/Intranet/circolare.pdf" style="position:fixed;left:0;top:0;width:300px;height:40px;display:block">Circolare</a>';
    </script>`,
  ombraCentrale: `<div id="h"></div><script>
      var r = document.getElementById('h').attachShadow({ mode: 'closed' });
      r.innerHTML = '<a href="file:///C:/Intranet/circolare.pdf" style="position:fixed;left:0;top:0;width:300px;height:40px;display:block">Circolare</a>';
    </script>`,
  riquadro: `<button id="b" style="position:fixed;left:0;top:0;width:300px;height:40px">Apri</button><script>
      document.getElementById('b').onclick = function () {
        var f = document.createElement('iframe'); f.style.display = 'none'; f.src = 'about:blank'; document.body.appendChild(f);
        window.open('file:///C:/Intranet/circolare.pdf', '_blank');
      };</script>`,
  riquadroFile: `<button id="b" style="position:fixed;left:0;top:0;width:300px;height:40px">Apri</button><div id="c"></div><script>
      document.getElementById('b').onclick = function () { var r = document.getElementById('c').attachShadow({ mode: 'closed' }); var f = document.createElement('iframe'); f.src = 'file:///C:/Intranet/anteprima.html'; r.appendChild(f); };</script>`,
  srcDopo: `<button id="b" style="position:fixed;left:0;top:0;width:300px;height:40px">Apri</button><script>
      document.getElementById('b').onclick = function () { var f = document.createElement('iframe'); document.body.appendChild(f); f.src = 'file:///C:/Intranet/anteprima.html'; };</script>`,
  sfondo: `<button id="b" style="position:fixed;left:0;top:0;width:300px;height:40px">Apri</button><div id="m"></div><script>
      document.getElementById('b').onclick = function () { var st = document.createElement('style'); st.textContent = '#m{width:20px;height:20px;background:url(file:///C:/x/casa.png)}'; document.head.appendChild(st); new Audio('file:///C:/x/clic.wav').play().catch(function(){}); };</script>`,
};

for (const [nome, html] of Object.entries(casi)) {
  test(`cdp ${nome}`, async ({ app, openTab, testServer }) => {
    const page = await openTab(testServer.html(`<title>T</title>${html}`));
    await page.waitForTimeout(400);
    await page.mouse.move(40, 20);
    await page.waitForTimeout(500);
    await app.evaluate(({ BrowserWindow }, u) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      const tab = tm.tabs.find((t) => t.view.webContents.getURL() === u);
      globalThis.__cdp = [];
      tab.view.webContents.debugger.on('message', (_e, m, p) => {
        if (/^(Page|Log|Runtime\.consoleAPI)/.test(m)) globalThis.__cdp.push(m + ' ' + JSON.stringify(p).slice(0, 400));
      });
    }, page.url());
    await page.mouse.click(40, 20, nome === 'ombraCentrale' ? { button: 'middle' } : {});
    await page.waitForTimeout(1500);
    const ev = await app.evaluate(() => globalThis.__cdp);
    console.log(`=== ${nome}\n${ev.join('\n')}`);
  });
}
