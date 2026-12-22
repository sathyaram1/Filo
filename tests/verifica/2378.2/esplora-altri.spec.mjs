// Esplorazione: si cancella prima di registrare.
import { readFileSync } from 'node:fs';
import { test } from '../../fixtures/electron.mjs';
import { quanti, ricarica, scrive } from '../../helpers/editorDelSito.mjs';

const DIR = '/tmp/claude-0/-home-user-Filo/8b249768-a811-5e4b-9020-1eee24714655/scratchpad/ed/out/';
test.describe.configure({ mode: 'parallel' });
test.setTimeout(120000);
const doc = (b) => `<!doctype html><html><head><meta charset="utf-8"><title>x</title></head><body style="margin:0;padding:24px;font-family:sans-serif">${b}</body></html>`;
const ed = (a) => `<div contenteditable="true" role="textbox" ${a} style="width:420px;min-height:40px;border:1px solid #999"></div>`;
const T = (page, s = '#box') => page.evaluate((x) => document.querySelector(x)?.innerText.trim(), s);
const dillo = (n, o) => console.log(`CASO ${n}`, JSON.stringify(o));

for (const nome of ['semplice', 'pm', 'lexical', 'draft', 'slate', 'quill', 'ck']) {
  test(`cursore ${nome}`, async ({ app, openTab, testServer }) => {
    const src = nome === 'semplice' ? '' : testServer.asset(readFileSync(`${DIR}${nome}.js`), 'text/javascript; charset=utf-8');
    const nativo = nome === 'lexical' || nome === 'semplice';
    const page = await testServer.openReady(openTab, doc(`<h2>Il post del giorno sulle torte di mele</h2><div style="width:480px;border:1px solid #999">
      <div id="box" ${nativo ? 'contenteditable="true" role="textbox" aria-label="Scrivi un commento" style="min-height:60px"' : ''}></div></div>
      <script>if(${nome === 'semplice'})window.E={get:()=>document.getElementById('box').innerText}</script>${src ? `<script src="${src}"></script>` : ''}`));
    const c = page.locator('[contenteditable=true]').first();
    await c.click(); await page.keyboard.type('testo mio'); await page.waitForTimeout(1500);
    await ricarica(page);
    await page.waitForFunction(() => window.E);
    await c.click();
    await page.waitForTimeout(4500);
    const tornato = await page.evaluate(() => E.get());
    await page.keyboard.type(' e poi');
    await page.waitForTimeout(800);
    const scritto = await page.evaluate(() => E.get());
    for (let i = 0; i < 4; i++) { await page.keyboard.press('Control+z'); await page.waitForTimeout(150); }
    const annullato = await page.evaluate(() => E.get());
    // Batte subito dopo la ricarica e per tutto il tempo in cui Filo potrebbe scrivere.
    await page.keyboard.press('Control+a'); await page.keyboard.press('Delete'); await page.keyboard.type('vecchio'); await page.waitForTimeout(1500);
    await ricarica(page); await page.waitForFunction(() => window.E);
    await c.click();
    await page.waitForTimeout(1700);
    let b = ''; for (let i = 0; i < 25; i++) { const k = 'abcdefghij'[i % 10]; await page.keyboard.type(k); b += k; await page.waitForTimeout(60); }
    await page.waitForTimeout(2500);
    const corsa = await page.evaluate(() => E.get());
    dillo(`cursore ${nome}`, { tornato, scritto, annullato, corsa: corsa === b ? 'ok' : corsa, tenuti: await quanti(app) });
  });
}

// La scheda chiusa subito dopo aver scritto, e riaperta.
test('chiusa subito', async ({ app, openTab, testServer }) => {
  const url = testServer.html(doc(`<h2>Il post del giorno sulle torte di mele</h2>${ed('id="box" aria-label="Scrivi un commento"')}`));
  let page = await openTab(url);
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  await page.locator('#box').click(); await page.keyboard.type('scritto e chiuso');
  await app.evaluate(({ BrowserWindow }) => { const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; t.closeTab ? t.closeTab(t.activeId) : t.close(t.activeId); });
  await page.waitForTimeout(2500).catch(() => {});
  page = await openTab(url);
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  await page.waitForTimeout(5000);
  dillo('chiusa subito', { v: await T(page), tenuti: await quanti(app) });
});

// Tante caselle modificabili uguali: quanto resta ferma la pagina.
for (const n of [1, 300, 1500]) test(`peso ${n}`, async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, doc(`<h2>Il post del giorno sulle torte di mele</h2>${Array.from({ length: 3000 }, (_, i) => `<p>Messaggio numero ${i} con qualche parola in più per fare volume nella pagina</p>`).join('')}
    ${Array.from({ length: n }, (_, i) => `<p>Paragrafo ${'abcdefghilmnopqrstuvz'[i % 21]}${'aeiou'[i % 5]}${'lmnrs'[Math.floor(i / 21) % 5]} del commento</p>${ed(`class="b" ${i === n - 1 ? 'id="box"' : ''} aria-label="Scrivi un commento"`)}`).join('')}
    <script>window.lunghi=[];new PerformanceObserver((l)=>{for(const e of l.getEntries())lunghi.push([Math.round(e.startTime),Math.round(e.duration)])}).observe({type:'longtask',buffered:true})</script>`));
  await scrive(page, app, 'il mio commento');
  await ricarica(page);
  await page.waitForTimeout(9000);
  dillo(`peso ${n}`, { v: await T(page), lunghi: await page.evaluate(() => lunghi) });
});
