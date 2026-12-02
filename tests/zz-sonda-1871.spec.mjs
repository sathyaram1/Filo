// Sonda temporanea (#1871): cosa arriva a console-message e al registro per ogni rifiuto. Da togliere.
import { test } from './fixtures/electron.mjs';
import fs from 'node:fs';

const CASI = {
  link: `<a id="x" href="file:///tmp/a.pdf">a</a><script>window.via=()=>document.getElementById('x').click()</script>`,
  ombra: `<div id="h"></div><script>var r=document.getElementById('h').attachShadow({mode:'closed'});r.innerHTML='<a href="file:///tmp/b.pdf">b</a>';window.via=()=>r.querySelector('a').click()</script>`,
  script: `<script>window.via=()=>{location.href='file:///tmp/c.pdf'}</script>`,
  finestra: `<script>window.via=()=>{window.open('file:///tmp/d.pdf')}</script>`,
  riquadroOmbra: `<div id="h"></div><script>var r=document.getElementById('h').attachShadow({mode:'closed'});window.via=()=>{var f=document.createElement('iframe');f.src='file:///tmp/e.html';r.appendChild(f)}</script>`,
  riquadroTolto: `<script>window.via=()=>{var f=document.createElement('iframe');f.style.display='none';f.src='file:///tmp/f.html';document.body.appendChild(f);setTimeout(()=>f.remove(),0)}</script>`,
  riquadro: `<script>window.via=()=>{var f=document.createElement('iframe');f.src='file:///tmp/f2.html';document.body.appendChild(f)}</script>`,
  immagine: `<script>window.via=()=>{var i=new Image();i.src='file:///tmp/g.png';document.body.appendChild(i)}</script>`,
  suono: `<script>window.via=()=>{new Audio('file:///tmp/h.wav').play().catch(()=>{})}</script>`,
  sfondo: `<div id="m">x</div><script>window.via=()=>{var s=document.createElement('style');s.textContent='#m{background:url(file:///tmp/i.png)}';document.head.appendChild(s)}</script>`,
  richiesta: `<script>window.via=()=>{fetch('file:///tmp/j.json').catch(()=>{})}</script>`,
  dati: `<a id="x" href="data:text/html,ciao">d</a><script>window.via=()=>document.getElementById('x').click()</script>`,
  modulo: `<form id="f" action="file:///tmp/k.pdf"></form><script>window.via=()=>document.getElementById('f').submit()</script>`,
  riquadroLink: `<iframe id="q" srcdoc="<a id=x href='file:///tmp/l.pdf'>l</a>"></iframe><script>window.via=()=>document.getElementById('q').contentDocument.getElementById('x').click()</script>`,
  riquadroLinkTop: `<iframe id="q" srcdoc="<a id=x target=_top href='file:///tmp/m.pdf'>m</a>"></iframe><script>window.via=()=>document.getElementById('q').contentDocument.getElementById('x').click()</script>`,
};

test('sonda', async ({ app, openTab, testServer }) => {
  test.setTimeout(240_000);
  const righe = [];
  for (const [nome, html] of Object.entries(CASI)) {
    const page = await openTab(testServer.html(`<title>${nome}</title>${html}`));
    const u = page.url();
    await app.evaluate(({ BrowserWindow, webContents }, url) => {
      globalThis.__sonda = [];
      const wc = webContents.getAllWebContents().find((w) => w.getURL() === url);
      wc.on('console-message', (e) => {
        let f = {};
        try { f = { url: e.frame && e.frame.url, top: !!(e.frame && !e.frame.parent), stesso: e.frame === wc.mainFrame, nulla: !e.frame }; } catch (err) { f = { err: String(err) }; }
        globalThis.__sonda.push({ level: e.level, msg: String(e.message).slice(0, 90), ...f });
      });
      try {
        if (!wc.debugger.isAttached()) wc.debugger.attach('1.3');
        wc.debugger.on('message', (_e, m, p) => { if (m === 'Log.entryAdded') globalThis.__sonda.push({ log: p.entry.source, txt: String(p.entry.text).slice(0, 90), url: p.entry.url, st: !!p.entry.stackTrace }); });
        wc.debugger.sendCommand('Log.enable');
      } catch (err) { globalThis.__sonda.push({ dbg: String(err) }); }
      wc.on('did-start-navigation', (d) => globalThis.__sonda.push({ nav: d.url, main: d.isMainFrame }));
    }, u);
    await page.waitForTimeout(300);
    await page.evaluate(() => window.via()).catch((e) => righe.push(`${nome}: eval ${e.message}`));
    await page.waitForTimeout(1200);
    const s = await app.evaluate(() => globalThis.__sonda);
    righe.push(`${nome}: ${JSON.stringify(s)}`);
  }
  fs.writeFileSync('/tmp/filo-lavori/sonda-1871.txt', righe.join('\n'));
});
