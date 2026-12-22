// Esplorazione: gli editor veri (fuori dal repo). Si cancella prima di registrare.
import { readFileSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { quanti, ricarica } from '../../helpers/editorDelSito.mjs';

const DIR = '/tmp/claude-0/-home-user-Filo/8b249768-a811-5e4b-9020-1eee24714655/scratchpad/ed/out/';
const NOMI = ['lexical', 'quill', 'pm', 'tiptap', 'draft', 'slate', 'ck', 'trix'];
test.describe.configure({ mode: 'parallel' });
test.setTimeout(120000);

const pagina = (src, { chat = false, bozza = -1, modo = 'sostituisce' } = {}) => `<!doctype html><html><head><meta charset="utf-8"><title>x</title></head>
<body style="padding:24px;font-family:sans-serif"><h2>Il post del giorno sulle torte di mele</h2><div style="width:480px;border:1px solid #999">
<div id="box" ${src.includes('lexical') ? 'contenteditable="true" role="textbox" aria-label="Scrivi un commento" style="min-height:60px"' : ''}></div></div>
<button id="invia" onclick="invia()">Invia</button><ul id="mandati"></ul><textarea id="altro"></textarea><p id="vuoto" style="height:120px">Testo</p>
<script>window.CHAT=${chat};window.errori=[];addEventListener('error',e=>errori.push(e.message));
window.invia=()=>{const t=E.get().trim();if(!t)return;localStorage.removeItem('bozza');setTimeout(()=>{const l=document.createElement('li');l.textContent=t;document.getElementById('mandati').append(l);E.set('')},300)};
window.pronto=()=>{const b=localStorage.getItem('bozza');if(b&&${bozza}>=0)setTimeout(()=>E.set(${JSON.stringify(modo)}==='aggiunge'&&E.get().trim()?E.get()+'\\n'+b:b),${bozza})};</script>
<script src="${src}"></script></body></html>`;

const get = (page) => page.evaluate(() => window.E.get());
const vedi = (page) => page.evaluate(() => { const b = document.querySelector('#box'); return (b.isContentEditable ? b : b.parentElement.querySelector('[contenteditable=true]')).innerText.replace(/\n+/g, '\n').trim(); });
const campo = (page) => page.locator('[contenteditable=true]').first();
async function apri(openTab, testServer, nome, o) {
  const src = testServer.asset(readFileSync(DIR + nome + '.js'), 'text/javascript; charset=utf-8') + '?' + nome;
  const page = await testServer.openReady(openTab, pagina(src, o));
  await page.waitForFunction(() => window.E);
  return page;
}

for (const nome of NOMI) {
  test(`${nome} righe`, async ({ app, openTab, testServer }) => {
    const page = await apri(openTab, testServer, nome, { bozza: 9000 });
    await campo(page).click();
    await page.keyboard.type('Ciao Marta'); await page.keyboard.press('Enter');
    await page.keyboard.type('seconda riga <b>x</b>'); await page.keyboard.press('Enter'); await page.keyboard.press('Enter');
    await page.keyboard.type('ultima');
    await page.keyboard.insertText(' 😀');
    await page.waitForTimeout(1200);
    const prima = await get(page);
    await ricarica(page);
    await page.waitForTimeout(5500);
    const dopo = await get(page); const v = await vedi(page);
    await page.evaluate(() => localStorage.setItem('bozza', 'bozza del sito'));
    await ricarica(page);
    await page.waitForTimeout(5500);
    const secondo = await get(page);
    await page.waitForTimeout(8000);
    console.log(`RIGHE ${nome}`, JSON.stringify({ prima, dopo, v, uguale: prima === dopo, secondo: secondo === dopo, conBozza: await get(page), vb: await vedi(page), err: await page.evaluate(() => errori) }));
  });
  test(`${nome} aggiunge`, async ({ app, openTab, testServer }) => {
    const page = await apri(openTab, testServer, nome, { bozza: 7000, modo: 'aggiunge' });
    await campo(page).click();
    await page.keyboard.type('testo mio'); await page.keyboard.press('Enter'); await page.keyboard.type('su due righe');
    await page.waitForTimeout(1200);
    await page.evaluate(() => localStorage.setItem('bozza', 'bozza del sito'));
    await ricarica(page);
    await page.waitForTimeout(5000);
    const prima = await get(page);
    await page.waitForTimeout(6500);
    console.log(`AGGIUNGE ${nome}`, JSON.stringify({ prima, dopo: await get(page), v: await vedi(page), err: await page.evaluate(() => errori) }));
  });
  test(`${nome} lungo`, async ({ app, openTab, testServer }) => {
    const page = await apri(openTab, testServer, nome, {});
    const righe = Array.from({ length: 40 }, (_, i) => `Riga ${i} con del testo un po' lungo, virgole, «virgolette» e altro ancora per arrivare a cento.`);
    await campo(page).click();
    await page.evaluate((t) => E.set(t), righe.join('\n'));
    await campo(page).click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' fine');
    await page.waitForTimeout(1500);
    const prima = await get(page);
    await ricarica(page);
    await page.waitForTimeout(6500);
    const dopo = await get(page);
    let k = 0; while (k < prima.length && prima[k] === dopo[k]) k++;
    console.log(`LUNGO ${nome}`, JSON.stringify({ l1: prima.length, l2: dopo.length, uguale: prima === dopo, diverso: prima === dopo ? '' : [prima.slice(Math.max(0, k - 30), k + 40), dopo.slice(Math.max(0, k - 30), k + 40)], tenuti: await quanti(app) }));
  });
  if (nome !== 'ck' && nome !== 'trix') test(`${nome} chat`, async ({ app, openTab, testServer }) => {
    const page = await apri(openTab, testServer, nome, { chat: true, bozza: 300 });
    await campo(page).click(); await page.keyboard.type('ci vediamo alle otto'); await page.waitForTimeout(1200);
    await ricarica(page); await page.waitForTimeout(5000);
    const rimesso = await get(page);
    await campo(page).click(); await page.keyboard.press('Control+End'); await page.keyboard.press('Enter');
    await page.waitForTimeout(6000);
    const a = { mandati: await page.locator('#mandati li').allInnerTexts(), dopo: await get(page), tenuti: await quanti(app) };
    // Con la bozza del sito.
    await campo(page).click(); await page.keyboard.type('seconda cosa'); await page.waitForTimeout(1200);
    await page.evaluate(() => localStorage.setItem('bozza', 'seconda cosa'));
    await ricarica(page); await page.waitForTimeout(4500);
    const r2 = await get(page);
    await campo(page).click(); await page.keyboard.press('Control+End'); await page.keyboard.press('Enter');
    await page.waitForTimeout(3500);
    const b = { mandati: await page.locator('#mandati li').allInnerTexts(), dopo: await get(page), tenuti: await quanti(app) };
    await ricarica(page); await page.waitForTimeout(4500);
    console.log(`CHAT ${nome}`, JSON.stringify({ rimesso, a, r2, b, fine: await get(page), err: await page.evaluate(() => errori) }));
  });
}
