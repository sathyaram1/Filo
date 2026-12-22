// Esplorazione: editor veri (Quill, Lexical, ProseMirror, Draft.js, Slate). Si cancella prima del verdetto.
import { readFileSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';

const BUNDLE = readFileSync(process.env.EDITORI_JS, 'utf8');

const quanti = (app) => app.evaluate(async () => {
  const rq = process.mainModule.require;
  const T = rq(rq('node:path').join(process.cwd(), 'src/main/services/testoDeiCampi.js'));
  return (await T.stato()).campi;
});

const pagina = (src, tipo, extra = '', ombra = false) => `<!doctype html><html><head><title>Chat</title></head><body style="margin:0;padding:24px;font-family:sans-serif">
<div id="ed" style="width:420px;min-height:60px;border:1px solid #999"></div>${extra}
<script src="${src}"></script><script>
const casa = document.getElementById('ed');
let dove = casa;
if (${ombra}) { const r = casa.attachShadow({ mode: 'open' }); dove = document.createElement('div'); r.appendChild(dove); }
monta(${JSON.stringify(tipo)}, dove);</script></body></html>`;

const ED = '#ed [contenteditable="true"], #ed[contenteditable="true"]';
const modello = (page) => page.evaluate(() => String(window.__modello).replace(/\n+/g, '\n'));
async function ricarica(page) {
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
}

test.describe.configure({ mode: 'parallel' });

for (const tipo of ['quill', 'lexical', 'lexical-rich', 'prosemirror', 'draft', 'slate']) {
  test(`${tipo}: torna, il sito lo riceve, l'utente continua`, async ({ app, openTab, testServer }) => {
    const src = testServer.asset(BUNDLE, 'text/javascript');
    const page = await testServer.openReady(openTab, pagina(src, tipo));
    await page.locator(ED).first().click();
    const lungo = 'Ciao 😀 <b>no</b> & "virgolette" '.repeat(60).trim();
    await page.keyboard.insertText(lungo);
    await page.keyboard.press('Enter');
    await page.keyboard.type('seconda riga');
    const atteso = `${lungo}\nseconda riga`;
    await expect.poll(() => modello(page)).toBe(atteso);
    await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
    await ricarica(page);
    await expect.poll(() => modello(page), { timeout: 10000 }).toBe(atteso);
    await page.waitForTimeout(2500);
    expect(await modello(page)).toBe(atteso);
    await page.locator(ED).first().click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' ok');
    await expect.poll(() => modello(page)).toBe(`${atteso} ok`);
  });

  test(`${tipo}: bozza tardi toglie quella di Filo`, async ({ app, openTab, testServer }) => {
    const src = testServer.asset(BUNDLE, 'text/javascript');
    const extra = `<script>window.addEventListener('load', () => { const b = localStorage.getItem('bozza'); if (b) setTimeout(() => window.bozza(b), 5000); });</script>`;
    const page = await testServer.openReady(openTab, pagina(src, tipo, extra));
    await page.locator(ED).first().click();
    await page.keyboard.type('testo di Filo');
    await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
    await page.evaluate(() => localStorage.setItem('bozza', 'bozza del sito'));
    await ricarica(page);
    await expect.poll(() => modello(page), { timeout: 4800 }).toBe('testo di Filo');
    await expect.poll(() => modello(page), { timeout: 8000 }).toBe('bozza del sito');
    await page.waitForTimeout(2000);
    expect(await modello(page)).toBe('bozza del sito');
  });

  test(`${tipo}: solo incollato, torna`, async ({ app, openTab, testServer }) => {
    const src = testServer.asset(BUNDLE, 'text/javascript');
    const page = await testServer.openReady(openTab, pagina(src, tipo));
    await app.evaluate(({ clipboard }) => clipboard.writeText('un paragrafo incollato da un altro documento'));
    await page.locator(ED).first().click();
    await page.keyboard.press('Control+v');
    await expect.poll(() => modello(page)).toBe('un paragrafo incollato da un altro documento');
    await page.waitForTimeout(3500);
    expect(await quanti(app)).toBe(1);
  });

  test(`${tipo}: dentro un componente (ombra), torna`, async ({ app, openTab, testServer }) => {
    test.skip(tipo === 'draft' || tipo === 'slate' || tipo === 'quill');
    const src = testServer.asset(BUNDLE, 'text/javascript');
    const page = await testServer.openReady(openTab, pagina(src, tipo, '', true));
    await page.locator(ED).first().click();
    await page.keyboard.type('risposta nel componente');
    await expect.poll(() => modello(page)).toBe('risposta nel componente');
    await expect.poll(() => quanti(app), { timeout: 8000 }).toBe(1);
    await ricarica(page);
    await expect.poll(() => modello(page), { timeout: 10000 }).toBe('risposta nel componente');
    await page.waitForTimeout(2500);
    expect(await modello(page)).toBe('risposta nel componente');
  });
}
