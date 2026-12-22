// Esplorazione: si cancella prima di registrare.
import { readFileSync } from 'node:fs';
import { test } from '../../fixtures/electron.mjs';
import { ricarica } from '../../helpers/editorDelSito.mjs';

const DIR = '/tmp/claude-0/-home-user-Filo/8b249768-a811-5e4b-9020-1eee24714655/scratchpad/ed/out/';
test.setTimeout(90000);
for (const nome of ['lexical', 'draft', 'slate']) for (const righe of [1, 2]) test(`${nome} aggiunge ${righe}`, async ({ openTab, testServer }) => {
  const src = testServer.asset(readFileSync(`${DIR}${nome}.js`), 'text/javascript; charset=utf-8');
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px"><h2>Il post del giorno sulle torte di mele</h2><div style="width:480px;border:1px solid #999">
    <div id="box" ${nome === 'lexical' ? 'contenteditable="true" role="textbox" aria-label="Scrivi un commento" style="min-height:60px"' : ''}></div></div><p id="vuoto" style="height:120px">Testo</p><script>window.ev=[];const t0=performance.now();
    for (const t of ['beforeinput','input','paste','selectionchange','focusin','focusout','keydown']) document.addEventListener(t, (e) => ev.push([Math.round(performance.now()), t, e.inputType || '', String(getSelection()).slice(0, 60), e.defaultPrevented, document.activeElement.tagName + document.activeElement.id].join('|')), true);
    window.pronto=()=>{const b=localStorage.getItem('bozza');if(b)setTimeout(()=>{ev.push(Math.round(performance.now())+'|BOZZA');E.set(E.get()+'\\n'+b)},6000)};</script><script src="${src}"></script></body></html>`);
  await page.locator('[contenteditable=true]').first().click();
  await page.keyboard.type('testo mio');
  if (righe > 1) { await page.keyboard.press('Enter'); await page.keyboard.type('su due righe'); }
  await page.waitForTimeout(1200);
  await page.evaluate(() => localStorage.setItem('bozza', 'bozza del sito'));
  await ricarica(page);
  await page.waitForTimeout(11000);
  console.log(`LEX ${nome} ${righe}`, JSON.stringify(await page.evaluate(() => ({ v: E.get(), dom: document.querySelector('[contenteditable=true]').innerHTML, ev }))));
});
